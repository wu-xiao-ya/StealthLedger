// Invert the projected semicircle to recover the two material coordinates
// along each viewing ray. Both hits use the original rounded sheet boundary.
const fragment = `
precision highp float;
uniform vec2 size, padding, normal, resolution;
uniform float edge, radius, corner, scale;
uniform vec3 tint;

float boundary(vec2 p) {
  vec2 q = abs(p - size * .5) - size * .5 + corner;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
}
float band(float delta, float width) {
  float d = delta / width;
  return exp(-d*d);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / scale - padding;
  float x = dot(p, normal) - edge;
  float r = max(.01, radius);
  float u = clamp(x / r, 0., 1.);
  float arc = asin(u);
  vec2 back = p + normal * ((3.141593 - arc) * r - x - min(x, 0.));
  vec2 front = p + normal * (arc * r - x);
  float outline = boundary(back);
  float hit = min(outline, max(boundary(front), -x * 8.));
  float distanceToFilm = max(hit, x-r);
  if (distanceToFilm > 25.) {
    gl_FragColor = vec4(0.);
    return;
  }
  float coverage = 1. - smoothstep(-.55, .55, distanceToFilm);
  float shadow = .11 * band(max(0., distanceToFilm), 9.) +
                 .23 * band(x - r, 5.) * band(max(0., hit), 4.);
  float streak = back.x + .36 * back.y + 9. * sin(back.y * .018);
  float reflection = band(streak - size.x * .26, 30.) +
                     .5 * band(streak - size.x * .74, 15.);
  float glint = band(u - .48, .23) * .7 + band(u - .97, .045) +
                .22 * band(x + r * .52, .34 * r);
  float rim = band(distanceToFilm, 1.05);
  float dark = .49 * band(u - .85, .115);
  vec3 color = mix(tint, vec3(1.), min(1., glint + rim + reflection * .35));
  color *= 1. - dark;
  float alpha = coverage * min(.98, .38 + reflection * .20 + glint * .54 +
                              dark + rim * .4 + .12 * smoothstep(0., .4, u));
  gl_FragColor = vec4(color * alpha, alpha + shadow * (1. - alpha));
}`;

function webgl(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(
    gl.VERTEX_SHADER,
    "attribute vec2 position; void main(){gl_Position=vec4(position,0.,1.);}",
  );
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = {};
  for (const name of [
    "normal",
    "size",
    "padding",
    "scale",
    "resolution",
    "corner",
    "edge",
    "radius",
    "tint",
  ]) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return {
    draw(
      { width, height, pad, scale, corner, tint },
      { nx, ny, edge, radius },
    ) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.normal, nx, ny);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform2f(uniforms.padding, 16, pad);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.scale, scale);
      gl.uniform1f(uniforms.corner, corner);
      gl.uniform1f(uniforms.edge, edge);
      gl.uniform1f(uniforms.radius, radius);
      gl.uniform3fv(
        uniforms.tint,
        tint.map((c) => c / 255),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

function fallback(canvas) {
  const ctx = canvas.getContext("2d");
  return {
    draw(
      { width, height, pad, scale, corner, tint },
      { nx, ny, edge, radius },
    ) {
      const reach = width + height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 16 * scale, pad * scale);
      ctx.transform(nx, ny, -ny, nx, nx * edge, ny * edge);
      ctx.beginPath();
      ctx.rect(-reach, -reach, reach + radius, 2 * reach);
      ctx.clip();
      const light = ctx.createLinearGradient(-radius * 2, 0, radius, 0);
      light.addColorStop(0, `rgba(${tint.join(",")},.42)`);
      light.addColorStop(0.55, `rgba(${tint.join(",")},.5)`);
      light.addColorStop(0.83, "#f5fcffef");
      light.addColorStop(0.94, "#3b587eb5");
      light.addColorStop(1, "#ffffff");
      // Mirror the detached rounded rectangle, allowing for the curved arc.
      ctx.save();
      ctx.translate(edge + radius * 2, 0);
      ctx.transform(-nx, -ny, -ny, nx, 0, 0);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(0, 0, width, height, corner);
      else ctx.rect(0, 0, width, height);
      ctx.restore();
      ctx.clip();
      ctx.fillStyle = light;
      ctx.fillRect(-reach, -reach, reach + radius, 2 * reach);
      ctx.strokeStyle = "#ffffffb0";
      ctx.stroke();
      ctx.restore();
    },
  };
}

export function renderer(host) {
  let canvas, engine, bounds;
  function mount(forceFallback) {
    canvas = document.createElement("canvas");
    engine = forceFallback ? null : webgl(canvas);
    if (!engine) {
      canvas = document.createElement("canvas");
      engine = fallback(canvas);
    } else {
      canvas.addEventListener(
        "webglcontextlost",
        () => {
          if (!host.isConnected) return;
          mount(true);
          if (bounds) resize(bounds);
        },
        { once: true },
      );
    }
    host.replaceChildren(canvas);
  }
  function resize(size) {
    bounds = size;
    const { width, height, pad, scale } = size;
    canvas.width = Math.ceil((width + 32) * scale);
    canvas.height = Math.ceil((height + pad * 2) * scale);
    canvas.style.cssText = `width:${width + 32}px;height:${height + pad * 2}px`;
  }
  mount(false);
  return {
    paint(size, shape) {
      if (bounds !== size) resize(size);
      engine.draw(size, shape);
    },
    reset() {
      bounds = null;
      canvas.width = canvas.height = 1;
    },
    dispose() {
      engine.dispose?.();
      host.replaceChildren();
    },
  };
}

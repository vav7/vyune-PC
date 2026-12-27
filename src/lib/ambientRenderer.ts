import { FIELD_SIZE, rasterizeField } from './mesh';

// A single small GPU surface, with analytic flow rather than animated filters.
export function createAmbientRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const floatFiltering = !!(
    gl.getExtension('OES_texture_float') && gl.getExtension('OES_texture_float_linear')
  );
  const program = gl.createProgram()!;
  const compile = (kind: number, code: string) => {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw Error('Ambient shader unavailable');
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  try {
    compile(
      gl.VERTEX_SHADER,
      `attribute vec2 p; varying vec2 uv; void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`,
    );
    compile(
      gl.FRAGMENT_SHADER,
      `#ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      varying vec2 uv; uniform sampler2D currentMap; uniform sampler2D previousMap;
      uniform float phase; uniform float blend;
      void main(){
        vec2 q=vec2(uv.x,1.-uv.y);
        vec2 flow = vec2(sin(q.y*4.8+phase), cos(q.x*4.2+phase*.81));
        flow += .48 * vec2(cos(q.x*3.9-phase*.63), sin(q.y*3.7-phase*.52));
        // Pin the boundary so the sampler never stretches a single edge texel.
        vec2 coord = .01 + .98 * (q + flow * .54 * q * (1. - q));
        vec3 c=mix(texture2D(previousMap,coord).rgb,texture2D(currentMap,coord).rgb,blend);
        gl_FragColor=vec4(c,1.);
      }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Ambient renderer unavailable');
  } catch {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const textures = [gl.createTexture()!, gl.createTexture()!];
  const uniforms = {
    phase: gl.getUniformLocation(program, 'phase'),
    blend: gl.getUniformLocation(program, 'blend'),
  };
  for (let i = 0; i < 2; i++) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, textures[i]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, i === 0 ? 'currentMap' : 'previousMap'), i);
  }
  let current: Float32Array | undefined;
  let previous: Float32Array | undefined;
  let started = 0,
    clock = 0,
    last = 0,
    frame = 0,
    active = false,
    still = false,
    enabled = true;
  function upload(slot: number, pixels: Float32Array) {
    gl!.activeTexture(gl!.TEXTURE0 + slot);
    gl!.bindTexture(gl!.TEXTURE_2D, textures[slot]);
    const size = floatFiltering ? FIELD_SIZE : 256;
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA,
      size,
      size,
      0,
      gl!.RGBA,
      floatFiltering ? gl!.FLOAT : gl!.UNSIGNED_BYTE,
      floatFiltering ? pixels : rasterizeField(pixels, size),
    );
  }
  let sizeDirty = true;
  function resizeSurface() {
    const { clientWidth, clientHeight } = canvas;
    // Preserve edge quality at desktop widths while bounding the fill rate on 4K monitors.
    const scale = Math.min(1, 1920 / Math.max(1, clientWidth, clientHeight));
    const width = Math.max(1, Math.round(clientWidth * scale));
    const height = Math.max(1, Math.round(clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl!.viewport(0, 0, width, height);
    sizeDirty = false;
  }
  function draw(now: number) {
    frame = 0;
    if (!enabled || gl!.isContextLost() || !current) return;
    if (sizeDirty || !last || now - last >= 31 || !active) {
      if (active && last) clock += Math.min(70, now - last) / 13000;
      last = now;
      if (sizeDirty) resizeSurface();
      const t = still ? 1 : Math.max(0, Math.min(1, (now - started) / 850));
      gl!.uniform1f(uniforms.phase, clock);
      gl!.uniform1f(uniforms.blend, t * t * (3 - 2 * t));
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    }
    if (active || (!still && now - started < 850)) frame = requestAnimationFrame(draw);
  }
  function wake() {
    if (!frame && enabled) {
      last = 0;
      frame = requestAnimationFrame(draw);
    }
  }
  return {
    setPixels(pixels: Float32Array) {
      if (current === pixels) return;
      // Collapse interrupted crossfades to the currently dominant field, not a blank frame.
      const prior = current && performance.now() - started < 425 ? (previous ?? current) : current;
      previous = prior ?? pixels;
      current = pixels;
      upload(1, previous);
      upload(0, pixels);
      started = prior ? performance.now() : performance.now() - 850;
      wake();
    },
    setActive(value: boolean, reduce: boolean, visible: boolean) {
      active = value;
      still = reduce;
      enabled = visible;
      if (!enabled) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else wake();
    },
    resize() {
      sizeDirty = true;
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

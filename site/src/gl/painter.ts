/**
 * The little of WebGL that the page needs: a fragment shader over the whole canvas. Every
 * scene is a formula, so there are no models or textures to load and no 3D library.
 */
export type Rgb = readonly [number, number, number];
export type Uniforms = Record<string, number | readonly number[]>;

const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

/** Null without WebGL, or where only the processor could draw it: the page then keeps its pictures. */
export function context(canvas: HTMLCanvasElement): WebGLRenderingContext | null {
  return canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
}

/** Compiles a shader and returns what draws it into a part of the canvas, from its lower left. */
export async function painter(gl: WebGLRenderingContext, fragment: string) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // Asking for the status too early blocks the page until the driver is done.
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    await new Promise((done) => setTimeout(done, 30));
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)).join("\n");
    throw new Error(logs || "WebGL is gone");
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const places = new Map<string, WebGLUniformLocation | null>();

  return (width: number, height: number, uniforms: Uniforms) => {
    gl.useProgram(program);
    gl.viewport(0, 0, width, height);
    for (const [name, value] of Object.entries({ ...uniforms, uSize: [width, height] })) {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      const place = places.get(name)!;
      if (typeof value === "number") gl.uniform1f(place, value);
      else if (value.length === 2) gl.uniform2f(place, value[0]!, value[1]!);
      else gl.uniform3f(place, value[0]!, value[1]!, value[2]!);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

/** The design's colours as they are in the present theme, for shaders; read them again when it changes. */
export function colors<Name extends string>(from: Element, names: readonly Name[]): Record<Name, Rgb> {
  const probe = document.createElement("i");
  probe.hidden = true;
  from.append(probe);
  const read = (name: string): Rgb => {
    probe.style.color = `var(--${name})`;
    const [r = 0, g = 0, b = 0] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
    return [r / 255, g / 255, b / 255];
  };
  const found = Object.fromEntries(names.map((name) => [name, read(name)])) as Record<Name, Rgb>;
  probe.remove();
  return found;
}

const AWAKE_MS = 4600; // nothing on the page moves by itself for longer than five seconds
const SLOW_MS = 1600;

/**
 * Calls `frame` while the element is on the screen and something has happened lately, then lets it
 * come to rest. `speed` falls from 1 to 0 as it does. Returns what wakes it.
 */
export function whileAwake(element: Element, frame: (seconds: number, speed: number, took: number) => void) {
  let request = 0;
  let until = 0;
  let last = 0;
  let visible = false;
  const tick = (now: number) => {
    const took = now - last;
    last = now;
    const left = until - now;
    frame(Math.min(took, 50) / 1000, Math.min(1, Math.max(0, left / SLOW_MS)), took);
    request = left > 0 ? requestAnimationFrame(tick) : 0;
  };
  const go = () => {
    if (request || !visible || document.hidden || performance.now() > until) return;
    last = performance.now();
    request = requestAnimationFrame(tick);
  };
  const wake = (ms = AWAKE_MS) => {
    until = Math.max(until, performance.now() + ms);
    go();
  };
  const rest = () => {
    cancelAnimationFrame(request);
    request = 0;
  };
  new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting;
    if (visible) wake();
    else rest();
  }).observe(element);
  document.addEventListener("visibilitychange", () => (document.hidden ? rest() : go()));
  return wake;
}

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Radio } from 'lucide-react';

export interface AnimatedShaderHeroProps {
  trustBadge?: {
    text: string;
    icons?: string[];
  };
  headline: {
    line1: string;
    line2: string;
  };
  subtitle: string;
  buttons?: {
    primary?: {
      text: string;
      onClick?: () => void;
    };
    secondary?: {
      text: string;
      onClick?: () => void;
    };
  };
  headerSlot?: React.ReactNode;
  className?: string;
}

const DEFAULT_SHADER_SOURCE = `#version 300 es
precision highp float;
out vec4 O;
uniform vec2 resolution;
uniform float time;
#define FC gl_FragCoord.xy
#define T time
#define R resolution
#define MN min(R.x,R.y)
float rnd(vec2 p) {
  p=fract(p*vec2(12.9898,78.233));
  p+=dot(p,p+34.56);
  return fract(p.x*p.y);
}
float noise(in vec2 p) {
  vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f);
  float
  a=rnd(i),
  b=rnd(i+vec2(1,0)),
  c=rnd(i+vec2(0,1)),
  d=rnd(i+1.);
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
float fbm(vec2 p) {
  float t=.0, a=1.; mat2 m=mat2(1.,-.5,.2,1.2);
  for (int i=0; i<5; i++) {
    t+=a*noise(p);
    p*=2.*m;
    a*=.5;
  }
  return t;
}
float clouds(vec2 p) {
  float d=1., t=.0;
  for (float i=.0; i<3.; i++) {
    float a=d*fbm(i*10.+p.x*.2+.2*(1.+i)*p.y+d+i*i+p);
    t=mix(t,d,a);
    d=a;
    p*=2./(i+1.);
  }
  return t;
}
void main(void) {
  vec2 uv=(FC-.5*R)/MN,st=uv*vec2(2,1);
  vec3 col=vec3(0);
  float bg=clouds(vec2(st.x+T*.5,-st.y));
  uv*=1.-.3*(sin(T*.2)*.5+.5);
  for (float i=1.; i<12.; i++) {
    uv+=.1*cos(i*vec2(.1+.01*i, .8)+i*i+T*.5+.1*uv.x);
    vec2 p=uv;
    float d=length(p);
    col+=.00125/d*(cos(sin(i)*vec3(1,2,3))+1.);
    float b=noise(i+p+bg*1.731);
    col+=.002*b/length(max(p,vec2(b*p.x*.02,p.y)));
    col=mix(col,vec3(bg*.25,bg*.137,bg*.05),d);
  }
  O=vec4(col,1);
}`;

class WebGLRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private vs: WebGLShader | null = null;
  private fs: WebGLShader | null = null;
  private buffer: WebGLBuffer | null = null;
  private scale: number;
  private shaderSource: string;
  private mouseMove: [number, number] = [0, 0];
  private mouseCoords: [number, number] = [0, 0];
  private pointerCoords: number[] = [0, 0];
  private nbrOfPointers = 0;

  private uniforms: {
    resolution: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    move: WebGLUniformLocation | null;
    touch: WebGLUniformLocation | null;
    pointerCount: WebGLUniformLocation | null;
    pointers: WebGLUniformLocation | null;
  } = {
    resolution: null,
    time: null,
    move: null,
    touch: null,
    pointerCount: null,
    pointers: null,
  };

  private vertexSrc = `#version 300 es
precision highp float;
in vec4 position;
void main(){gl_Position=position;}`;

  private vertices = [-1, 1, -1, -1, 1, 1, 1, -1];

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, scale: number) {
    this.canvas = canvas;
    this.gl = gl;
    this.scale = scale;
    this.gl.viewport(0, 0, canvas.width, canvas.height);
    this.shaderSource = DEFAULT_SHADER_SOURCE;
  }

  updateMove(deltas: [number, number]) {
    this.mouseMove = deltas;
  }

  updateMouse(coords: [number, number]) {
    this.mouseCoords = coords;
  }

  updatePointerCoords(coords: number[]) {
    this.pointerCoords = coords;
  }

  updatePointerCount(nbr: number) {
    this.nbrOfPointers = nbr;
  }

  updateScale(scale: number) {
    this.scale = scale;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  getScale() {
    return this.scale;
  }

  private compile(shader: WebGLShader, source: string): boolean {
    const gl = this.gl;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Shader compilation error:', gl.getShaderInfoLog(shader));
      return false;
    }
    return true;
  }

  setup(): boolean {
    const gl = this.gl;
    this.vs = gl.createShader(gl.VERTEX_SHADER);
    this.fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!this.vs || !this.fs) return false;

    if (!this.compile(this.vs, this.vertexSrc)) return false;
    if (!this.compile(this.fs, this.shaderSource)) return false;

    this.program = gl.createProgram();
    if (!this.program) return false;

    gl.attachShader(this.program, this.vs);
    gl.attachShader(this.program, this.fs);
    gl.linkProgram(this.program);

    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      console.error('Shader link error:', gl.getProgramInfoLog(this.program));
      return false;
    }
    return true;
  }

  init() {
    const gl = this.gl;
    if (!this.program) return;

    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.vertices), gl.STATIC_DRAW);

    const position = gl.getAttribLocation(this.program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = {
      resolution: gl.getUniformLocation(this.program, 'resolution'),
      time: gl.getUniformLocation(this.program, 'time'),
      move: gl.getUniformLocation(this.program, 'move'),
      touch: gl.getUniformLocation(this.program, 'touch'),
      pointerCount: gl.getUniformLocation(this.program, 'pointerCount'),
      pointers: gl.getUniformLocation(this.program, 'pointers'),
    };
  }

  render(now = 0) {
    const gl = this.gl;
    if (!this.program || gl.getProgramParameter(this.program, gl.DELETE_STATUS)) return;

    gl.clearColor(0.03, 0.06, 0.11, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);

    if (this.uniforms.resolution) {
      gl.uniform2f(this.uniforms.resolution, this.canvas.width, this.canvas.height);
    }
    if (this.uniforms.time) {
      gl.uniform1f(this.uniforms.time, now * 1e-3);
    }
    if (this.uniforms.move) {
      gl.uniform2f(this.uniforms.move, this.mouseMove[0], this.mouseMove[1]);
    }
    if (this.uniforms.touch) {
      gl.uniform2f(this.uniforms.touch, this.mouseCoords[0], this.mouseCoords[1]);
    }
    if (this.uniforms.pointerCount) {
      gl.uniform1i(this.uniforms.pointerCount, this.nbrOfPointers);
    }
    if (this.uniforms.pointers && this.pointerCoords.length >= 2) {
      gl.uniform2fv(this.uniforms.pointers, this.pointerCoords);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  reset() {
    const gl = this.gl;
    if (this.buffer) {
      gl.deleteBuffer(this.buffer);
      this.buffer = null;
    }
    if (this.program && !gl.getProgramParameter(this.program, gl.DELETE_STATUS)) {
      if (this.vs) {
        gl.detachShader(this.program, this.vs);
        gl.deleteShader(this.vs);
        this.vs = null;
      }
      if (this.fs) {
        gl.detachShader(this.program, this.fs);
        gl.deleteShader(this.fs);
        this.fs = null;
      }
      gl.deleteProgram(this.program);
      this.program = null;
    }
  }
}

class PointerHandler {
  private element: HTMLCanvasElement;
  private scale: number;
  private active = false;
  private pointers = new Map<number, [number, number]>();
  private lastCoords: [number, number] = [0, 0];
  private moves: [number, number] = [0, 0];

  private onPointerDown: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;

  constructor(element: HTMLCanvasElement, scale: number) {
    this.element = element;
    this.scale = scale;

    const map = (x: number, y: number): [number, number] => [
      x * this.scale,
      element.height - y * this.scale,
    ];

    this.onPointerDown = (e) => {
      this.active = true;
      this.pointers.set(e.pointerId, map(e.clientX, e.clientY));
    };

    this.onPointerUp = (e) => {
      if (this.count === 1) {
        this.lastCoords = this.first;
      }
      this.pointers.delete(e.pointerId);
      this.active = this.pointers.size > 0;
    };

    this.onPointerMove = (e) => {
      if (!this.active) return;
      this.lastCoords = [e.clientX, e.clientY];
      this.pointers.set(e.pointerId, map(e.clientX, e.clientY));
      this.moves = [this.moves[0] + e.movementX, this.moves[1] + e.movementY];
    };

    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointerleave', this.onPointerUp);
    element.addEventListener('pointermove', this.onPointerMove);
  }

  destroy() {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointerleave', this.onPointerUp);
    this.element.removeEventListener('pointermove', this.onPointerMove);
  }

  updateScale(scale: number) {
    this.scale = scale;
  }

  get count() {
    return this.pointers.size;
  }

  get move(): [number, number] {
    return this.moves;
  }

  get coords(): number[] {
    return this.pointers.size > 0 ? Array.from(this.pointers.values()).flat() : [0, 0];
  }

  get first(): [number, number] {
    const val = this.pointers.values().next().value;
    return val ?? this.lastCoords;
  }
}

const useShaderBackground = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglReady, setWebglReady] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) {
      setWebglReady(false);
      return;
    }

    const dpr = Math.max(1, 0.75 * window.devicePixelRatio);
    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const width = rect?.width || window.innerWidth;
      const height = rect?.height || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      renderer.updateScale(dpr);
    };

    const renderer = new WebGLRenderer(canvas, gl, dpr);
    const pointers = new PointerHandler(canvas, dpr);

    if (!renderer.setup()) {
      setWebglReady(false);
      pointers.destroy();
      return;
    }

    renderer.init();
    resize();

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId: number | undefined;

    const loop = (now: number) => {
      renderer.updateMouse(pointers.first);
      renderer.updatePointerCount(pointers.count);
      renderer.updatePointerCoords(pointers.coords);
      renderer.updateMove(pointers.move);
      renderer.render(now);
      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    loop(0);
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== undefined) cancelAnimationFrame(rafId);
      pointers.destroy();
      renderer.reset();
    };
  }, []);

  return { canvasRef, webglReady };
};

const ICON_TONE_CLASSES = ['text-yellow-300', 'text-orange-300', 'text-amber-300'];

export const AnimatedShaderHero: React.FC<AnimatedShaderHeroProps> = ({
  trustBadge,
  headline,
  subtitle,
  buttons,
  headerSlot,
  className = '',
}) => {
  const { canvasRef, webglReady } = useShaderBackground();

  return (
    <section
      className={`relative flex min-h-screen w-full flex-col overflow-hidden bg-[#080F1C] ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full touch-none ${webglReady ? 'block' : 'hidden'}`}
      />

      {/* Fallback atmospheric gradient if WebGL2 is unavailable */}
      {!webglReady && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(234,88,12,0.42)_0%,rgba(120,53,15,0.28)_34%,rgba(8,15,28,1)_75%)]"
        />
      )}

      {/* Subtle bottom fade so content below integrates seamlessly into dark navy */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-[#080F1C]"
      />

      {headerSlot && <div className="relative z-20">{headerSlot}</div>}

      {/* Hero Content Overlay */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-20 pt-12 text-white">
        {trustBadge && (
          <div className="animate-fade-in-down mb-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-300/30 bg-orange-500/10 px-5 py-2.5 text-sm backdrop-blur-md">
              {trustBadge.icons && trustBadge.icons.length > 0 && (
                <div className="flex items-center gap-1">
                  {trustBadge.icons.map((icon, index) => (
                    <span
                      key={`${icon}-${index}`}
                      className={ICON_TONE_CLASSES[index % ICON_TONE_CLASSES.length]}
                    >
                      {icon}
                    </span>
                  ))}
                </div>
              )}
              <span className="text-orange-100">{trustBadge.text}</span>
            </div>
          </div>
        )}

        <div className="mx-auto max-w-5xl space-y-6 text-center">
          <div className="space-y-2">
            <h1 className="animate-fade-in-up animation-delay-200 font-display bg-gradient-to-r from-orange-300 via-yellow-400 to-amber-300 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-6xl lg:text-7xl">
              {headline.line1}
            </h1>
            <h2 className="animate-fade-in-up animation-delay-400 font-display bg-gradient-to-r from-yellow-300 via-orange-400 to-red-400 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-6xl lg:text-7xl">
              {headline.line2}
            </h2>
          </div>

          <div className="animate-fade-in-up animation-delay-600 mx-auto max-w-3xl">
            <p className="text-base font-normal leading-relaxed text-orange-50/90 sm:text-xl">
              {subtitle}
            </p>
          </div>

          {buttons && (
            <div className="animate-fade-in-up animation-delay-800 mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
              {buttons.primary && (
                <button
                  type="button"
                  onClick={buttons.primary.onClick}
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-orange-500 to-yellow-500 px-8 py-3.5 text-base font-semibold text-neutral-950 transition-all duration-200 hover:scale-[1.03] hover:from-orange-400 hover:to-yellow-400 hover:shadow-xl hover:shadow-orange-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:w-auto"
                >
                  <span>{buttons.primary.text}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {buttons.secondary && (
                <button
                  type="button"
                  onClick={buttons.secondary.onClick}
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full border border-orange-300/35 bg-orange-500/10 px-8 py-3.5 text-base font-semibold text-orange-50 backdrop-blur-md transition-all duration-200 hover:scale-[1.03] hover:border-orange-300/60 hover:bg-orange-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 sm:w-auto"
                >
                  <span>{buttons.secondary.text}</span>
                  <Radio className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default AnimatedShaderHero;

/** Whether this browser can draw the table: WebGL exists and a context can be made. */
export function hasWebGL(): boolean {
    if (typeof (globalThis as { WebGLRenderingContext?: unknown }).WebGLRenderingContext === 'undefined') return false;
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        if (!gl) return false;
        (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context')?.loseContext();
        return true;
    } catch {
        return false;
    }
}

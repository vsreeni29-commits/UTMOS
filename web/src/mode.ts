/** True in the browser-only build published to GitHub Pages (vite build --mode pages). */
export const BROWSER_ONLY = import.meta.env.MODE === 'pages';

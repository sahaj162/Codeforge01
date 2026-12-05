export const LANGS = {
  cpp: { id: 'cpp', label: 'C++ (GNU G++)', monaco: 'cpp', file: 'main.cpp',
    starter: '#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello, CodeForge!" << endl;\n    return 0;\n}\n' },
  java: { id: 'java', label: 'Java', monaco: 'java', file: 'Main.java',
    starter: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, CodeForge!");\n    }\n}\n' },
  python: { id: 'python', label: 'Python 3', monaco: 'python', file: 'main.py',
    starter: 'print("Hello, CodeForge!")\n' },
  javascript: { id: 'javascript', label: 'JavaScript (Node.js)', monaco: 'javascript', file: 'main.js',
    starter: 'console.log("Hello, CodeForge!");\n' },
  // Web project: three files, rendered in the browser with a live preview instead of being sent to a code runner.
  web: { id: 'web', label: 'Web (HTML/CSS/JS)', web: true, file: 'index.html' },
}

// The files of a web project. Their code is stored in the workspace under these keys.
export const WEB_FILES = {
  html: { file: 'index.html', monaco: 'html', label: 'HTML',
    starter: '<main class="card">\n  <h1>Hello, CodeForge!</h1>\n  <p>Edit the HTML, CSS and JS tabs. The preview updates as you type.</p>\n  <button id="btn">Click me</button>\n  <p id="count">Clicked 0 times</p>\n</main>\n' },
  css: { file: 'style.css', monaco: 'css', label: 'CSS',
    starter: 'body {\n  font-family: system-ui, sans-serif;\n  display: grid;\n  place-items: center;\n  min-height: 100vh;\n  margin: 0;\n  background: #f4f4f5;\n}\n\n.card {\n  background: white;\n  padding: 24px 32px;\n  border-radius: 12px;\n  box-shadow: 0 8px 24px rgba(0, 0, 0, .08);\n  text-align: center;\n}\n\nbutton {\n  padding: 8px 16px;\n  border-radius: 8px;\n  border: 0;\n  background: #111;\n  color: white;\n  cursor: pointer;\n}\n' },
  webjs: { file: 'script.js', monaco: 'javascript', label: 'JS',
    starter: 'let clicks = 0;\nconst btn = document.getElementById("btn");\nconst count = document.getElementById("count");\n\nbtn.addEventListener("click", () => {\n  clicks++;\n  count.textContent = `Clicked ${clicks} time${clicks === 1 ? "" : "s"}`;\n  console.log("Button clicked", clicks);\n});\n' },
}
export const STARTERS = {
  ...Object.fromEntries(Object.entries(LANGS).filter(([, v]) => !v.web).map(([k, v]) => [k, v.starter])),
  ...Object.fromEntries(Object.entries(WEB_FILES).map(([k, v]) => [k, v.starter])),
}
// Which language a stored code key belongs to (the three web files all count as "web").
export const langOfKey = k => WEB_FILES[k] ? 'web' : k

// Builds the page shown in the live preview (and downloaded / opened in a new tab).
// With `console: true` a small script is added first that forwards console output and errors to the editor.
const BRIDGE = `<script>(function(){var send=function(level,args){try{parent.postMessage({__cf:1,level:level,text:Array.prototype.map.call(args,function(a){
if(a instanceof Error)return a.name+': '+a.message;if(typeof a==='object'&&a!==null){try{return JSON.stringify(a,null,2)}catch(e){return String(a)}}return String(a)}).join(' ')},'*')}catch(e){}};
['log','info','warn','error','debug'].forEach(function(l){var o=console[l];console[l]=function(){send(l==='debug'?'log':l,arguments);return o&&o.apply(console,arguments)}});
addEventListener('error',function(e){send('error',[e.message+(e.lineno?' (line '+e.lineno+')':'')])});
addEventListener('unhandledrejection',function(e){send('error',['Unhandled promise rejection: '+(e.reason&&e.reason.message||e.reason)])});})()<\/script>`
export function buildWebPage(c, { console: bridge = false } = {}) {
  const close = s => String(s || '').replace(/<\/(script|style)/gi, '<\\/$1')
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n${bridge ? BRIDGE + '\n' : ''}<style>\n${close(c.css)}\n</style>\n</head>\n<body>\n${c.html || ''}\n<script>\n${close(c.webjs)}\n<\/script>\n</body>\n</html>\n`
}

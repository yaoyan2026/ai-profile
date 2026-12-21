# -*- coding: utf-8 -*-
"""把 src/ 下的 CSS 与引擎 JS 打包成自包含单文件 HTML（三端通用）。"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "人物觉醒工作台.html"

engine_files = ["01-data.js", "02-distill.js", "03-awaken.js", "04-chat.js", "06-ollama.js", "07-final.js", "08-kb.js", "09-elements.js",
                "10-reborn.js", "11-newlife.js", "12-roster.js", "13-studio.js", "14-produce.js", "15-soul.js",
                "16-craft.js", "17-fullrole.js"]
engine = "\n\n".join((SRC / f).read_text(encoding="utf-8") for f in engine_files)
css = (SRC / "style.css").read_text(encoding="utf-8")
app = (SRC / "05-app.js").read_text(encoding="utf-8")
tpl = (SRC / "index.html").read_text(encoding="utf-8")

js = (
    "window.AW = window.AW || {};\n"
    "AW.__ENGINE_SRC__ = " + json.dumps(engine, ensure_ascii=False) + ";\n"
    "AW.__CSS__ = " + json.dumps(css, ensure_ascii=False) + ";\n\n"
    + engine + "\n\n" + app
)
# 防止内联脚本被 </script> 提前闭合
js = js.replace("</script", "<\\/script")
html = tpl.replace("/*__CSS__*/", css).replace("/*__JS__*/", js)
assert "/*__CSS__*/" not in html and "/*__JS__*/" not in html
OUT.write_text(html, encoding="utf-8")
print("已打包:", OUT, OUT.stat().st_size, "bytes")

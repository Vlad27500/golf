#!/usr/bin/env python3
"""Génère les icônes « 4 Majeurs » (variante A, palette vintage).

Usage : python3 tools/make_icon.py
Écrit icons/icon.svg, puis les PNG icon-192, icon-512 et icon-maskable-512
(rendus avec les outils intégrés à macOS : qlmanage et sips).
"""
import pathlib
import shutil
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"

P = dict(tl="#2e5e4e", tr="#6b4f2a", bl="#efe6d2", br="#1f3a5f", az="#e7a1b0", azc="#f2d27a", tro="#e9dcc0",
         red="#a63a32", can="#1f3a5f", star="#efe6d2", fw="#efe6d2", jug="#d9b45a", ball="#2e5e4e")

PETALS = "".join(f'<ellipse cx="50" cy="33" rx="11" ry="17" fill="{P["az"]}" transform="rotate({r} 50 50)"/>'
                 for r in (0, 72, 144, 216, 288))
STRIPES = "".join(f'<rect x="22" y="{y}" width="56" height="5.7" fill="{P["red"]}"/>' for y in (30, 41.4, 52.8, 64.3))

# Les 4 symboles : azalée (Masters), trophée Wanamaker (PGA), drapeau (US Open), Claret Jug (The Open).
CONTENT = f"""
<g transform="translate(4,4) scale(.72)">{PETALS}<circle cx="50" cy="50" r="7" fill="{P['azc']}"/></g>
<g transform="translate(124,4) scale(.72)" fill="{P['tro']}"><path d="M26 40L74 40C74 58 64 66 50 66C36 66 26 58 26 40Z"/><path d="M30 40C34 30 66 30 70 40Z"/><circle cx="50" cy="28" r="4"/><path d="M27 44C14 44 14 58 31 60M73 44C86 44 86 58 69 60" fill="none" stroke="{P['tro']}" stroke-width="4"/><rect x="46" y="66" width="8" height="12"/><rect x="36" y="78" width="28" height="5"/><rect x="32" y="83" width="36" height="6"/></g>
<g transform="translate(4,124) scale(.72)"><rect x="22" y="30" width="56" height="40" fill="{P['fw']}"/>{STRIPES}<rect x="22" y="30" width="26" height="22.8" fill="{P['can']}"/><polygon points="35,34 36.8,38.2 41.2,38.2 37.7,40.8 39,45 35,42.4 31,45 32.3,40.8 28.8,38.2 33.2,38.2" fill="{P['star']}"/><rect x="18" y="26" width="4" height="58" fill="#8d8d8d"/></g>
<g transform="translate(124,124) scale(.72)" fill="{P['jug']}"><path d="M38 42C29 56 30 72 40 80L60 80C70 72 71 56 62 42Z"/><path d="M42 43L44 27L56 27L58 43Z"/><ellipse cx="50" cy="25" rx="9" ry="3"/><circle cx="50" cy="19" r="3"/><path d="M45 29L31 22L36 32Z"/><path d="M58 31C76 31 78 60 63 67" fill="none" stroke="{P['jug']}" stroke-width="4"/><rect x="42" y="80" width="16" height="4"/><rect x="37" y="84" width="26" height="6"/></g>
<circle cx="100" cy="100" r="31" fill="#fff" stroke="{P['ball']}" stroke-width="3"/><g fill="#dfe6e0"><circle cx="86" cy="88" r="2.5"/><circle cx="114" cy="88" r="2.5"/><circle cx="84" cy="112" r="2.5"/><circle cx="116" cy="112" r="2.5"/><circle cx="100" cy="80" r="2.5"/><circle cx="100" cy="121" r="2.5"/></g>
<text x="100" y="114" text-anchor="middle" font-size="40" font-weight="bold" fill="{P['ball']}" font-family="Helvetica, Arial, sans-serif">4</text>
"""
QUADS = (f'<rect width="100" height="100" fill="{P["tl"]}"/><rect x="100" width="100" height="100" fill="{P["tr"]}"/>'
         f'<rect y="100" width="100" height="100" fill="{P["bl"]}"/><rect x="100" y="100" width="100" height="100" fill="{P["br"]}"/>')
HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="512" height="512">'

NORMAL = (f'{HEAD}<defs><clipPath id="r"><rect width="200" height="200" rx="44"/></clipPath></defs>'
          f'<g clip-path="url(#r)">{QUADS}</g>{CONTENT}</svg>\n')
# Version Android « masquable » : fond bord à bord, dessin resserré dans la zone sûre.
MASKABLE = f'{HEAD}{QUADS}<g transform="translate(100,100) scale(.72) translate(-100,-100)">{CONTENT}</g></svg>\n'


def render(svg_text, out_png, size):
    with tempfile.TemporaryDirectory() as tmp:
        src = pathlib.Path(tmp) / "icon.svg"
        src.write_text(svg_text, encoding="utf-8")
        subprocess.run(["qlmanage", "-t", "-s", "512", "-o", tmp, str(src)], check=True, capture_output=True)
        png = pathlib.Path(tmp) / "icon.svg.png"
        if size != 512:
            subprocess.run(["sips", "-z", str(size), str(size), str(png)], check=True, capture_output=True)
        shutil.copyfile(png, out_png)


if __name__ == "__main__":
    (ICONS / "icon.svg").write_text(NORMAL, encoding="utf-8")
    render(NORMAL, ICONS / "icon-512.png", 512)
    render(NORMAL, ICONS / "icon-192.png", 192)
    render(MASKABLE, ICONS / "icon-maskable-512.png", 512)
    print("Icônes générées dans", ICONS)

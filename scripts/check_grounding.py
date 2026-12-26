"""Serve a page of ten numbered buttons, to measure how accurately the model clicks."""

import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

_PORT = 8766
# Centre of buttons 1 to 10, in percent of the page: scattered, never adjacent.
_POSITIONS = (
    (12, 22),
    (78, 70),
    (45, 15),
    (20, 80),
    (88, 25),
    (55, 52),
    (8, 50),
    (65, 88),
    (33, 40),
    (92, 90),
)


def _page() -> bytes:
    buttons = "".join(
        f'<button data-n="{n}" style="left:{x}%;top:{y}%">{n}</button>'
        for n, (x, y) in enumerate(_POSITIONS, 1)
    )
    return f"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Skyhand: click accuracy</title>
<style>
  body {{ margin: 0; height: 100vh; overflow: hidden; font: 18px system-ui, sans-serif;
         background: #fff; color: #111; user-select: none; }}
  button {{ position: absolute; width: 48px; height: 48px; margin: -24px 0 0 -24px;
           padding: 0; font: bold 20px system-ui, sans-serif; }}
  button.hit {{ background: #2e7d32; color: #fff; }}
  button.miss {{ background: #c62828; color: #fff; }}
  p {{ position: absolute; left: 0; right: 0; top: 66%; margin: 0; text-align: center;
      pointer-events: none; }}
</style>
{buttons}
<p id="score" role="status">Click the buttons from 1 to 10 in order. F5 to start again.</p>
<script>
  // One attempt per number: any click on the page is the attempt for the next one.
  let next = 1, correct = 0;
  addEventListener("click", (event) => {{
    if (next > 10) return;
    const hit = event.target.dataset.n === String(next);
    if (hit) correct += 1;
    document.querySelector(`[data-n="${{next}}"]`).className = hit ? "hit" : "miss";
    let text = `Correct: ${{correct}}/${{next}}`;
    if (next === 10) text += correct >= 8 ? ": PASS" : ": FAIL (at least 8/10 needed)";
    document.getElementById("score").textContent = text;
    next += 1;
  }});
</script>
</html>
""".encode()


class _Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path != "/":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        body = _page()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args) -> None:
        pass


def main() -> None:
    argparse.ArgumentParser(
        description=f"Serve a page of 10 numbered buttons at http://127.0.0.1:{_PORT}/ . "
        "It takes at least 8/10 clicked in order to pass. This does not touch the mouse.",
    ).parse_args()
    with ThreadingHTTPServer(("127.0.0.1", _PORT), _Handler) as server:
        print(
            f"Open http://127.0.0.1:{_PORT}/ (F11 for full screen). Ctrl+C to quit.",
            flush=True,
        )
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

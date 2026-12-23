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
<html lang="vi">
<meta charset="utf-8">
<title>skyhand: kiểm tra định vị</title>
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
<p id="score" role="status">Bấm lần lượt từ 1 đến 10. F5 để làm lại.</p>
<script>
  // One attempt per number: any click on the page is the attempt for the next one.
  let next = 1, correct = 0;
  addEventListener("click", (event) => {{
    if (next > 10) return;
    const hit = event.target.dataset.n === String(next);
    if (hit) correct += 1;
    document.querySelector(`[data-n="${{next}}"]`).className = hit ? "hit" : "miss";
    let text = `Đúng ${{correct}}/${{next}}`;
    if (next === 10) text += correct >= 8 ? ": ĐẠT" : ": KHÔNG ĐẠT (cần ít nhất 8/10)";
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
        description=f"Mở trang 10 nút đánh số tại http://127.0.0.1:{_PORT}/ . "
        "Đạt khi bấm đúng thứ tự ít nhất 8/10. Script không động vào chuột.",
    ).parse_args()
    with ThreadingHTTPServer(("127.0.0.1", _PORT), _Handler) as server:
        print(
            f"Mở http://127.0.0.1:{_PORT}/ (nhấn F11 cho toàn màn hình). Ctrl+C để thoát.",
            flush=True,
        )
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

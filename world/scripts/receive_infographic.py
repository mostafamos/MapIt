"""Receive the original infographic through the owner-only Cloud preview."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError


DESTINATION = Path(__file__).resolve().parents[1] / "input" / "infographic.source"
MAX_BYTES = 16 * 1024 * 1024
PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Upload the world inventions map</title>
<style>
body{background:#101c2a;color:#f7edda;font:20px system-ui;margin:0;padding:2rem}
main{max-width:32rem;margin:12vh auto}button,input{font:inherit;margin:1rem 0}
button{background:#ffd487;color:#17202b;border:0;padding:.5rem 1.2rem;border-radius:.5rem}
</style>
<main>
<h1>Upload the world inventions map</h1>
<form>
<label for="source">Choose the original world inventions map in JPG or PNG format</label><br>
<input id="source" type="file" accept="image/jpeg,image/png" required><br>
<button>Upload map</button>
</form>
<p role="status"></p>
</main>
<script>
const form = document.querySelector("form");
const status = document.querySelector("[role=status]");
form.onsubmit = async event => {
  event.preventDefault();
  const file = document.querySelector("#source").files[0];
  const button = form.querySelector("button");
  button.disabled = true;
  status.textContent = "Uploading…";
  try {
    const response = await fetch("/infographic", {method: "POST", body: file});
    status.textContent = await response.text();
  } catch {
    status.textContent = "Upload failed. Try again.";
  } finally {
    button.disabled = false;
  }
};
</script>
"""


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, message, kind="text/plain"):
        body = message.encode()
        self.send_response(code)
        self.send_header("Content-Type", f"{kind}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            self.reply(200, PAGE, "text/html")
        else:
            self.reply(404, "الصفحة غير موجودة.")

    def do_POST(self):
        if self.path != "/infographic":
            self.reply(404, "الصفحة غير موجودة.")
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            length = 0
        if not 0 < length <= MAX_BYTES:
            self.reply(413, "Choose an image under 16 MB.")
            return
        self.connection.settimeout(30)
        try:
            body = self.rfile.read(length)
            with Image.open(BytesIO(body)) as image:
                if image.format not in ("JPEG", "PNG"):
                    raise ValueError("Unexpected image format")
                image.verify()
            with Image.open(BytesIO(body)) as image:
                width, height = ImageOps.exif_transpose(image).size
                if width < 600 or abs((width / height) / (1280 / 720) - 1) > 0.005:
                    self.reply(422, "Choose the complete World inventions map in its original proportions.")
                    return
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
            self.reply(422, "Choose a valid JPG or PNG.")
            return
        try:
            with DESTINATION.open("xb") as target:
                target.write(body)
        except FileExistsError:
            self.reply(409, "The World inventions map is already in the workspace.")
            return
        self.reply(201, "World inventions map received. Return to the chat and say “Uploaded.”")


if __name__ == "__main__":
    with ThreadingHTTPServer(("0.0.0.0", 3000), Handler) as server:
        server.serve_forever()

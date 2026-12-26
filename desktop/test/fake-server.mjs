// Stands in for the Python server. argv: port, mode.
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const [port, mode, log] = [Number(process.argv[2]), process.argv[3], process.argv[4]];
const TOKEN = "s3cret-token_value";
const note = (line) => log && appendFileSync(log, `${line}\n`);
note(`pid ${process.pid}`);

if (mode === "crash") {
  console.error("Traceback\nRuntimeError: boom");
  process.exit(3);
}
if (mode === "uinput") {
  console.error("Skyhand cannot open /dev/uinput. Allow your login session to use it:");
  process.exit(1);
}
if (mode === "bind") {
  console.log(`Open http://127.0.0.1:${port}/#${TOKEN}`);
  console.error("ERROR: [Errno 98] error while attempting to bind: address already in use");
  process.exit(1);
}
if (mode === "stubborn") process.on("SIGTERM", () => note("ignored"));
else process.on("SIGTERM", () => (note("term"), process.exit(0)));

if (mode === "robbed") console.log(`Open http://127.0.0.1:${port}/#${TOKEN}`); // another took the port
if (mode === "silent" || mode === "robbed") setInterval(() => {}, 1000);
else {
  createServer((request, response) => {
    note(`${request.method} ${request.url} origin=${request.headers.origin}`);
    response.statusCode = mode === "nostop" && request.url === "/api/stop" ? 500 : 200;
    response.end("{}");
    if (request.url === "/die") process.exit(7);
  }).listen(port, "127.0.0.1", () => {
    if (mode === "elsewhere") console.log(`Open http://evil.example/#${TOKEN}`);
    console.log("starting");
    console.log(`Open http://127.0.0.1:${port}/#${TOKEN}`);
    console.error(`leak ${TOKEN} and key-from-settings`);
  });
}

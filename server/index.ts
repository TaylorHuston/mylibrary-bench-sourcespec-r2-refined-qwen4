import { createApp } from "./app.js";

const defaultPort = process.env.NODE_ENV === "production" ? 3000 : 3001;
const port = Number(process.env.API_PORT ?? process.env.PORT ?? defaultPort);
const host = process.env.HOST ?? "127.0.0.1";

const app = createApp();
app.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`);
});

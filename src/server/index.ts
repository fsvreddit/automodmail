import { Hono } from "hono";
import { createServer, getServerPort } from "@devvit/web/server";
import { getRequestListener } from "@hono/node-server";
import { registerRoutes } from "devvit-routes-helper";
import { routes } from "./routes";
import { onAppUpgrade } from "./triggers/onAppUpgrade";

const application = new Hono();

registerRoutes(application, routes);

application.post("/internal/triggers/app-upgrade", onAppUpgrade);

const server = createServer(getRequestListener(application.fetch));
server.on("error", (err) => {
    console.error(`server error; ${err.stack}`);
});

const port = getServerPort();
server.listen(port);

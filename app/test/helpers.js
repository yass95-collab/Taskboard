const { createApp } = require("../src/app");

async function startServer(db) {
  const server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

module.exports = { startServer };
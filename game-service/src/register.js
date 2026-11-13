async function registerService() {
  const managerUrl = process.env.SERVICE_MANAGER_URL;
  const port = process.env.PORT || 3000;

  if (!managerUrl) {
    console.warn("SERVICE_MANAGER_URL no configurada");
    return;
  }

  const service = {
    name: "game",
    url: `http://game-service:${port}`,
    health: "/health"
  };

  try {
    const response = await fetch(
      `${managerUrl}/services/register`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(service)
      }
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    console.log("Game Service registrado correctamente");
  } catch (error) {
    console.error(
      "Error registrando Game Service:",
      error.message
    );
  }
}

module.exports = { registerService };
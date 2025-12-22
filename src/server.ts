import "dotenv/config";

// Add error handling for imports
let app;
try {
  const appModule = await import("./app.js");
  app = appModule.app;
} catch (error) {
  console.error("❌ Failed to import app:", error);
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 4000;

try {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
  });
} catch (error) {
  console.error("❌ Failed to start server:", error);
  process.exit(1);
}

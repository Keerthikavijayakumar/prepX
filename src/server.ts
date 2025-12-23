import "dotenv/config";

// Add error handling for imports
let app;
try {
  // Use dynamic import for both local development and Vercel
  const appModule = await import("./app.js");
  app = appModule.default || appModule.app;
} catch (error) {
  console.error("❌ Failed to import app:", error);
  process.exit(1);
}

// For local development, listen on PORT
if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "qa") {
  const PORT = Number(process.env.PORT) || 4000;

  try {
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

// Export for Vercel
export default app;

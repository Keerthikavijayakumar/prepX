# TalentFlow Backend - Simplified

## 🚀 Ultra-Simple Express.js Backend

### Structure
```
src/
├── app.ts              # Express app setup
├── server.ts           # Server entry point
├── middleware/         # Error & 404 handlers
│   ├── errorHandler.ts
│   └── notFoundHandler.ts
└── routes/             # API routes
    ├── index.ts        # Main router
    └── health.ts       # Health check endpoint
```

### Available Endpoints
- `GET /health` - Basic health check
- `GET /api/health` - Detailed health check with system info

### Development
```bash
npm run dev     # Start development server
npm run build   # Build for production
npm start       # Run production server
```

### Dependencies
- **express** - Web framework
- **dotenv** - Environment variables
- **typescript** - Type safety
- **nodemon** - Development hot reload

This is a minimal, production-ready Express.js backend focused on simplicity and maintainability.
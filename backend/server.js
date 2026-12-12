const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const http = require('http');
require('dotenv').config();
const chatRoutes = require('./routes/chatMentor');
const { initChatWs } = require('./realtime/chatRealtime');
const directChatRoutes = require('./routes/chat');
const feedRoutes = require('./routes/feed');


const runMigrations = require('./database/migrate');

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);

// Middlewares
app.use(express.static('public'));

const uploadsPath = process.env.UPLOADS_PATH || path.join(__dirname, 'uploads');
const setUploadHeaders = (req, res) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
};

app.use('/uploads', (req, res, next) => {
  setUploadHeaders(req, res);
  next();
});
app.use('/uploads', express.static(uploadsPath));

// CORS Configuration
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.BACKEND_URL
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.log('⚠️  CORS bloqueado para origem:', origin);
      callback(new Error('Não autorizado pelo CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

app.use(helmet());
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 🔥 MIDDLEWARE DE DEBUG PARA IDENTIFICAR ROTAS
app.use((req, res, next) => {
  console.log(`📍 ${req.method} ${req.originalUrl}`);
  next();
});

// 1. Auth routes
try {
  const authRoutes = require('./routes/auth');
  app.use('/api/auth', authRoutes);
} catch (error) {
  console.error('❌ ERRO CRÍTICO: Falha ao carregar rotas de auth:', error.message);
}

// 2. User routes
try {
  const userRoutes = require('./routes/users');
  app.use('/api/users', userRoutes);
} catch (error) {
  console.log('⚠️  Rotas de usuários não disponíveis:', error.message);
}

// 3. Admin routes
try {
  const adminRoutes = require('./routes/admin');
  app.use('/api/admin', adminRoutes);
} catch (error) {
  console.log('⚠️  Rotas de admin não disponíveis:', error.message);
}

// 4. Chat IA routes
try {
  app.use('/api/chatMentor', chatRoutes);
} catch (error) {
  console.log('⚠️  Rotas de mentor (IA) não disponíveis:', error.message);
}

// 4b. Chat 1:1 routes
try {
  app.use('/api/chat', directChatRoutes);
} catch (error) {
  console.log('Rotas de chat (1:1) nao disponiveis:', error.message);
}

// 5. Mentor routes
try {
  const mentorsRoutes = require('./routes/mentors');
  app.use('/api/mentors', mentorsRoutes);
} catch (error) {
  console.error('❌ ERRO ao carregar rotas de mentores:', error.message);
}

// 6. Mentor profile routes
try {
  const mentorProfileRoutes = require('./routes/mentorProfile');
  app.use('/api/mentor-profile', mentorProfileRoutes);
} catch (error) {
  console.log('⚠️  Rotas de mentor-profile não disponíveis:', error.message);
}

// 7. Upload routes
try {
  const uploadRoutes = require('./routes/upload');
  app.use('/api/upload', uploadRoutes);
} catch (error) {
  console.error('❌ ERRO ao carregar rotas de upload:', error.message);
}

// 8. Mentoria routes
try {
  const mentoriasRoutes = require('./routes/mentorias');
  app.use('/api/mentorias', mentoriasRoutes);
} catch (error) {
  console.log('⚠️  Rotas de mentoria não disponíveis:', error.message);
}

// 9. Sessões routes
try {
  const sessoesRoutes = require('./routes/sessoes');
  app.use('/api/sessoes', sessoesRoutes);
} catch (error) {
  console.log('⚠️  Rotas de sessões não disponíveis:', error.message);
}

// 10. Profile routes
try {
  const profileRoutes = require('./routes/profile');
  app.use('/api/profile', profileRoutes);
} catch (error) {
  console.error('❌ Erro ao carregar rotas de perfil:', error.message);
}

// 10b. Goals routes
try {
  const goalsRoutes = require('./routes/goals');
  app.use('/api/goals', goalsRoutes);
} catch (error) {
  console.log('⚠️  Rotas de metas não disponíveis:', error.message);
}

// 10b. Goals routes
try {
  const goalsRoutes = require('./routes/goals');
  app.use('/api/goals', goalsRoutes);
} catch (error) {
  console.log('⚠️  Rotas de metas não disponíveis:', error.message);
}

// 10c. Feed routes
try {
  app.use('/api/feed', feedRoutes);
} catch (error) {
  console.log('⚠️  Rotas do feed não disponíveis:', error.message);
}

// 10d. Mentor applications routes
try {
  const mentorApplicationsRoutes = require('./routes/mentorApplications');
  app.use('/api/mentor-applications', mentorApplicationsRoutes);
} catch (error) {
  console.log('⚠️  Rotas de candidatura a mentor não disponíveis:', error.message);
}

// 10e. Matchmaking routes
try {
  const matchmakingRoutes = require('./routes/matchmaking');
  app.use('/api/matchmaking', matchmakingRoutes);
} catch (error) {
  console.log('⚠️  Rotas de matchmaking não disponíveis:', error.message);
}

// 10f. Reputation routes
try {
  const reputationRoutes = require('./routes/reputation');
  app.use('/api/reputation', reputationRoutes);
} catch (error) {
  console.log('⚠️  Rotas de reputação não disponíveis:', error.message);
}

// 10g. Payments routes
try {
  const paymentRoutes = require('./routes/payments');
  app.use('/api/payments', paymentRoutes);
} catch (error) {
  console.log('⚠️  Rotas de pagamentos não disponíveis:', error.message);
}

// 11. Inscrições routes
try {
  const inscricoesRoutes = require('./routes/inscricoes');
  app.use('/api/inscricoes', inscricoesRoutes);
} catch (error) {
  console.log('⚠️  Rotas de inscrição não disponíveis:', error.message);
}

// 12. Statistics routes
try {
  const statisticsRoutes = require('./routes/statistics');
  app.use('/api/statistics', statisticsRoutes);
} catch (error) {
  console.log('⚠️  Rotas de estatísticas não disponíveis:', error.message);
}

// 13. Public profile routes
try {
  const publicProfileRoutes = require('./routes/publicProfile');
  app.use('/api/public', publicProfileRoutes);
} catch (error) {
  console.log('⚠️  Rotas de perfil público não disponíveis:', error.message);
}

// 14. Oper1one CRM (empresas, projectos, agentes de IA, execução e resultados)
try {
  const oper1oneRoutes = require('./routes/oper1one');
  app.use('/api/oper1one', oper1oneRoutes);
} catch (error) {
  console.error('❌ ERRO ao carregar rotas do Oper1one:', error.message);
}

// HEALTH CHECK PARA TESTE
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Servidor funcionando!',
    timestamp: new Date().toISOString(),
    uploadsPath: path.join(__dirname, 'uploads'),
    staticRoutes: [
      '/uploads/avatars/* - Arquivos de avatar',
      '/api/test-avatar/:filename - Teste de avatar',
      '/api/debug-avatars - Listar avatars'
    ]
  });
});

// 🔥 ROTA PARA LISTAR TODAS AS ROTAS REGISTRADAS
app.get('/api/routes', (req, res) => {
  const routes = [];

  app._router.stack.forEach((middleware) => {
    if (middleware.route) {
      // Rotas diretas
      routes.push({
        path: middleware.route.path,
        method: Object.keys(middleware.route.methods)[0]?.toUpperCase()
      });
    } else if (middleware.name === 'router') {
      // Rotas do router
      middleware.handle.stack.forEach((handler) => {
        if (handler.route) {
          const routePath = handler.route.path;
          const basePath = middleware.regexp.toString()
            .replace('/^', '')
            .replace('\\/?(?=\\/|$)/i', '')
            .replace(/\\/g, '')
            .replace('/^', '')
            .replace('(?=\\/|$)/i', '');

          routes.push({
            path: basePath + routePath,
            method: Object.keys(handler.route.methods)[0]?.toUpperCase()
          });
        }
      });
    }
  });

  res.json({ success: true, routes });
});

// FALLBACK PARA 404
app.use('/api/*', (req, res) => {
  console.log(`❌ Rota não encontrada: ${req.method} ${req.originalUrl}`);
  res.status(404).json({
    success: false,
    message: 'Rota não encontrada',
    path: req.originalUrl,
    availableRoutes: [
      '/api/health',
      '/api/routes',
      '/api/auth/*',
      '/api/users/*',
      '/api/admin/*',
      '/api/mentor/*',
      '/api/mentors/*',
      '/api/test-avatar/*',
      '/api/debug-avatars'
    ]
  });
});


// Iniciar servidor
async function startServer() {
  try {
    console.log('\n🗄️  Executando migrações...');
    await runMigrations();

    initChatWs(server, { allowedOrigins });

    const PORT = process.env.PORT || 5000;

    server.listen(PORT, () => {
      console.log('\n🎉 Servidor FIN Mentorship iniciado com sucesso!');
      console.log(`📍 Porta: ${PORT}`);
      console.log(`📍 Ambiente: ${process.env.NODE_ENV || 'development'}`);
      console.log(`📍 Banco: ${process.env.DB_NAME || 'FINMENT_DB'}`);
      console.log('\n📋 Endpoints principais:');
      console.log(`   GET  http://localhost:${PORT}/api/health`);
      console.log(`   GET  http://localhost:${PORT}/api/routes`);
      console.log(`   POST http://localhost:${PORT}/api/auth/register`);
      console.log(`   POST http://localhost:${PORT}/api/auth/login`);
      console.log(`   GET  http://localhost:${PORT}/api/auth/profile`);
      console.log(`   GET  http://localhost:${PORT}/api/mentors`);
    });

  } catch (error) {
    console.error('💥 Falha ao iniciar servidor:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('🛑 Recebido SIGTERM, encerrando servidor...');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('🛑 Recebido SIGINT, encerrando servidor...');
  process.exit(0);
});

startServer();

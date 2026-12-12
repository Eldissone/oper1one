// backend/middlewares/auth.js
const jwt = require('jsonwebtoken');
const db = require('../config/database'); // Adicione esta linha

const authenticate = async (req, res, next) => { // Mude para async
  try {
    let authHeader = req.header('Authorization');
    let token = null;

    // Fallback: tentar cookie fin_token se header ausente
    if (!authHeader) {
      try {
        const rawCookie = req.headers.cookie || '';
        const match = rawCookie.match(/(?:^|;)\s*fin_token=([^;]+)/);
        if (match && match[1]) {
          try {
            token = decodeURIComponent(match[1]);
          } catch (e) {
            token = match[1];
          }
          authHeader = `Bearer ${token}`;
        }
      } catch (e) {}
    }

    if (!authHeader) {
      console.log('❌ Token não fornecido');
      return res.status(401).json({
        success: false,
        message: 'Token de acesso não fornecido'
      });
    }

    if (!authHeader.startsWith('Bearer ')) {
      console.log('❌ Formato de token inválido');
      return res.status(401).json({
        success: false,
        message: 'Formato de token inválido'
      });
    }

    token = token || authHeader.substring(7);

    if (!token) {
      console.log('❌ Token vazio');
      return res.status(401).json({
        success: false,
        message: 'Token de acesso não fornecido'
      });
    }

    // Verificar token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 🔥 CORREÇÃO CRÍTICA: Buscar dados atualizados do banco
    const userQuery = 'SELECT id, email, first_name, last_name, role FROM users WHERE id = $1';
    const userResult = await db.query(userQuery, [decoded.userId]);
    
    if (userResult.rows.length === 0) {
      console.log('❌ Usuário não encontrado no banco');
      return res.status(401).json({
        success: false,
        message: 'Usuário não encontrado'
      });
    }
    
    const userFromDB = userResult.rows[0];
    // 🔥 CORREÇÃO: Usar dados ATUALIZADOS do banco, não do token
    req.user = {
      id: userFromDB.id,
      email: userFromDB.email,
      firstName: userFromDB.first_name,
      lastName: userFromDB.last_name,
      role: userFromDB.role // ⚠️ IMPORTANTE: Role do banco, não do token
    };
    
    // Manter compatibilidade
    req.userId = userFromDB.id;
    
    next();

  } catch (error) {
    console.error('❌ Erro na autenticação:', error.message);
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Token inválido'
      });
    }
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expirado'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Erro na autenticação: ' + error.message
    });
  }
};

module.exports = { authenticate };

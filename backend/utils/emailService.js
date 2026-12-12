// utils/emailService.js - VERSÃO CORRIGIDA
const nodemailer = require('nodemailer');

// Configurar transporter
let cachedTransporter = null;

const buildTransportConfig = () => {
  const authUser = process.env.EMAIL_USER;
  const authPass = process.env.EMAIL_PASS;

  if (!authUser || !authPass) {
    throw new Error('EMAIL_USER/EMAIL_PASS nao configurados');
  }

  const timeoutEnv = Number(process.env.EMAIL_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutEnv) ? timeoutEnv : 100000;
  const poolEnabled = process.env.EMAIL_POOL ? process.env.EMAIL_POOL === 'true' : true;

  const baseConfig = {
    auth: {
      user: authUser,
      pass: authPass
    },
    pool: poolEnabled,
    maxConnections: 3,
    maxMessages: 50,
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs
  };

  const host = process.env.EMAIL_HOST;
  const portEnv = process.env.EMAIL_PORT;
  const secureEnv = process.env.EMAIL_SECURE;

  if (host || portEnv) {
    const port = portEnv ? Number(portEnv) : 465;
    const secureDefault = port === 465;
    const secure = secureEnv !== undefined ? secureEnv === 'true' : secureDefault;
    return {
      ...baseConfig,
      host: host || 'smtp.gmail.com',
      port,
      secure
    };
  }

  const service = process.env.EMAIL_SERVICE || 'gmail';
  return { ...baseConfig, service };
};

const createTransporter = () => {
  if (cachedTransporter) return cachedTransporter;
  const config = buildTransportConfig();
  cachedTransporter = nodemailer.createTransport(config);
  return cachedTransporter;
};

// Função para enviar email de recuperação de senha
async function sendPasswordResetEmail(email, resetToken, userName) {
  try {
    const frontendBaseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const resetLink = `${frontendBaseUrl}/reset-password?token=${resetToken}`;

    const transporter = createTransporter();

    const fromAddress = process.env.EMAIL_FROM || process.env.EMAIL_USER || 'noreply@Oper1One.com';

    const mailOptions = {
      from: `"Oper1One" <${fromAddress}>`,
      to: email,
      subject: '🔐 Recuperação de Senha - Oper1One',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #FF7A00, #FF9A3D); color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0; }
            .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
            .button { background: #FF7A00; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold; }
            .footer { text-align: center; margin-top: 20px; font-size: 12px; color: #666; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Oper1One</h1>
              <p>Gestão e crescimento de negócios</p>
            </div>
            <div class="content">
              <h2>Olá ${userName},</h2>
              <p>Recebemos uma solicitação para redefinir sua senha na plataforma Oper1One.</p>
              <p>Clique no botão abaixo para criar uma nova senha:</p>
              
              <div style="text-align: center; margin: 30px 0;">
                <a href="${resetLink}" class="button">
                  Redefinir Minha Senha
                </a>
              </div>
              
              <p>Se o botão não funcionar, copie e cole este link no seu navegador:</p>
              <p style="background: #eee; padding: 10px; border-radius: 5px; word-break: break-all;">
                ${resetLink}
              </p>
              
              <p><strong>Este link expira em 1 hora.</strong></p>
              
              <p>Se você não solicitou esta recuperação, ignore este email - sua senha atual continuará funcionando.</p>
              
              <div class="footer">
                <p>Atenciosamente,<br>Equipe Oper1One</p>
                <p>Este é um email automático, por favor não responda.</p>
              </div>
            </div>
          </div>
        </body>
        </html>
      `
    };

    console.log('📤 Tentando enviar email para:', email);
    if (process.env.NODE_ENV === 'development') {
      console.log('🔗 Link de reset:', resetLink);
    }

    const result = await transporter.sendMail(mailOptions);
    console.log('✅ Email enviado com sucesso para:', email);
    console.log('📨 Message ID:', result.messageId);

    return result;

  } catch (error) {
    console.error('❌ Erro ao enviar email:', error.message);
    console.error('🔍 Detalhes do erro:', error);
    throw error;
  }
}

module.exports = { sendPasswordResetEmail };

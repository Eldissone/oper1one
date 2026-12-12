// firebase-config.js
const firebaseConfig = {
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_PROJETO.firebaseapp.com",
  projectId: "SEU_PROJETO_ID",
  storageBucket: "SEU_PROJETO.appspot.com",
  messagingSenderId: "SEU_SENDER_ID",
  appId: "SEU_APP_ID"
};

// Inicializar Firebase
const app = firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// Configurar provedores
const googleProvider = new firebase.auth.GoogleAuthProvider();
const linkedinProvider = new firebase.auth.OAuthProvider('linkedin.com');
const appleProvider = new firebase.auth.OAuthProvider('apple.com');

// Configurar escopos
googleProvider.addScope('email');
googleProvider.addScope('profile');

linkedinProvider.addScope('r_emailaddress');
linkedinProvider.addScope('r_liteprofile');

appleProvider.addScope('email');
appleProvider.addScope('name');
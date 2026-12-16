// Every Spanish (es-CO) string the UI shows lives here, so copy changes never touch
// components, tests reference the same text (`es.auth.linkInvalid`), and another language
// later is one more file with the same shape. Plain object + `as const` = literal types.
export const es = {
  app: {
    name: "danance",
    tagline: "Tus finanzas y tu portafolio, en un solo lugar.",
  },
  meta: {
    signUp: "Crear cuenta · danance",
    signIn: "Ingresar · danance",
    checkEmail: "Revisa tu correo · danance",
    forgotPassword: "Recuperar contraseña · danance",
    resetPassword: "Nueva contraseña · danance",
    home: "Inicio · danance",
    settings: "Ajustes · danance",
  },
  nav: {
    label: "Navegación principal",
    home: "Inicio",
    settings: "Ajustes",
    signOut: "Salir",
  },
  theme: {
    label: "Tema",
    light: "Claro",
    dark: "Oscuro",
    system: "Sistema",
  },
  fields: {
    name: "Nombre",
    email: "Correo electrónico",
    password: "Contraseña",
    newPassword: "Nueva contraseña",
    passwordHint: "Mínimo 12 caracteres. Una frase larga es más segura que una clave corta.",
  },
  auth: {
    or: "o",
    google: "Continuar con Google",
    captchaPending: "Completa la verificación de seguridad para continuar.",
    linkInvalid:
      "Este enlace ya no es válido: venció o ya se usó. Ingresa de nuevo y, si tu correo aún no está verificado, te enviaremos un enlace nuevo.",
    signUp: {
      title: "Crea tu cuenta",
      description: "Empieza a ordenar tus finanzas en minutos.",
      submit: "Crear cuenta",
      submitting: "Creando cuenta…",
      haveAccount: "¿Ya tienes cuenta?",
      signInLink: "Ingresa",
    },
    signIn: {
      title: "Ingresa a danance",
      description: "Usa tu correo y contraseña.",
      submit: "Ingresar",
      submitting: "Ingresando…",
      forgot: "¿Olvidaste tu contraseña?",
      noAccount: "¿No tienes cuenta?",
      signUpLink: "Crea una",
      verificationResent:
        "Tu correo aún no está verificado. Te enviamos un enlace nuevo: ábrelo para activar tu cuenta.",
      passwordChanged: "Tu contraseña se actualizó. Ingresa con la nueva.",
    },
    checkEmail: {
      title: "Revisa tu correo",
      description:
        "Te enviamos un enlace para confirmar tu correo. Ábrelo desde este dispositivo para entrar a danance. El enlace vence en una hora.",
      notReceived: "¿No llegó? Revisa la carpeta de spam o ingresa para recibir uno nuevo.",
      backToSignIn: "Ir a ingresar",
    },
    forgotPassword: {
      title: "Recupera tu contraseña",
      description: "Escribe tu correo y te enviaremos un enlace para crear una nueva.",
      submit: "Enviar enlace",
      submitting: "Enviando…",
      sent: "Si existe una cuenta con ese correo, te enviamos un enlace para restablecer tu contraseña. Vence en una hora.",
      backToSignIn: "Volver a ingresar",
    },
    resetPassword: {
      title: "Crea una nueva contraseña",
      description: "Al guardarla cerraremos tu sesión en todos los dispositivos.",
      submit: "Guardar contraseña",
      submitting: "Guardando…",
      requestNew: "Pedir un enlace nuevo",
    },
    errors: {
      invalidCredentials: "El correo o la contraseña no coinciden.",
      passwordTooShort: "La contraseña debe tener al menos 12 caracteres.",
      passwordTooLong: "La contraseña no puede superar 128 caracteres.",
      invalidEmail: "Escribe un correo electrónico válido.",
      captcha: "No pudimos completar la verificación de seguridad. Inténtalo de nuevo.",
      tooManyRequests: "Demasiados intentos. Espera un minuto e inténtalo de nuevo.",
      generic: "Algo salió mal. Inténtalo de nuevo.",
    },
  },
  home: {
    greeting: (name: string) => `Hola, ${name}`,
    emptyTitle: "Aquí verás tu resumen",
    emptyBody:
      "Pronto podrás registrar ingresos, gastos y metas, y seguir tu portafolio en dólares desde esta página.",
    settingsCta: "Revisa tus ajustes",
  },
  settings: {
    title: "Ajustes",
    description: "Ajusta tu moneda, tu ingreso fijo y las conexiones con otros servicios.",
    save: "Guardar cambios",
    saving: "Guardando…",
    saved: "Ajustes guardados.",
    general: {
      title: "General",
      baseCurrency: "Moneda base",
      timezone: "Zona horaria",
      theme: "Tema",
    },
    fixedIncome: {
      title: "Ingreso fijo",
      description: "Tu sueldo u otro ingreso que se repite cada mes.",
      amount: "Monto mensual",
      amountHint: "Usa puntos para los miles y coma para los decimales. Ej.: 8.000.000",
      day: "Día del mes",
      auto: "Registrar automáticamente cada mes",
    },
    leftovers: {
      title: "Sobrantes",
      description: "Cada cuánto te recordamos revisar lo que te sobró.",
      reviewEveryDays: "Recordatorio (días)",
    },
    ai: {
      title: "Inteligencia artificial",
      description: "Elige el modelo y guarda tu propia clave de API.",
      model: "Modelo",
      apiKey: "Clave de API de Anthropic",
    },
    market: {
      title: "Datos de mercado",
      description: "Conecta Profit para consultar precios de tu portafolio.",
      token: "Token de Profit",
    },
    secret: {
      endsIn: "Termina en",
      updatedOn: (date: string) => `Actualizada el ${date}`,
      replaceLabel: "Nuevo valor",
      save: "Guardar clave",
      replace: "Reemplazar",
      remove: "Eliminar",
      writeOnly: "Por seguridad, nunca volvemos a mostrar el valor guardado.",
    },
    secretSaved: "Guardada",
    secretErrors: {
      invalid: "La clave no es válida: debe tener entre 8 y 512 caracteres y no incluir espacios.",
    },
    errors: {
      required_together:
        "El monto y el día del ingreso fijo van juntos: completa ambos o déjalos vacíos.",
      out_of_range: "Este valor está fuera del rango permitido.",
      invalid: "Este valor no es válido.",
      requires_fixed_income:
        "Para registrar el ingreso automáticamente, define primero el monto y el día.",
      locked: "Ya tienes movimientos registrados, así que la moneda base no se puede cambiar.",
    },
    currencies: { COP: "Peso colombiano (COP)", USD: "Dólar estadounidense (USD)" },
    models: {
      "claude-opus-5-5": "Claude Opus 5.5",
      "claude-sonnet-5-5": "Claude Sonnet 5.5",
      "claude-haiku-5-5": "Claude Haiku 5.5",
    },
  },
  errors: {
    title: "Algo salió mal",
    notFoundTitle: "Página no encontrada",
    notFound: "La página que buscas no existe o cambió de dirección.",
    unexpected: "Ocurrió un error inesperado. Inténtalo de nuevo en un momento.",
    backHome: "Volver al inicio",
  },
} as const;

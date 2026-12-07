# OAuth do Publisher

O código mantém publicação desativada por padrão. Para ativar uma plataforma, configure os segredos fora do repositório:

```text
SOIA_YOUTUBE_CLIENT_ID / SOIA_YOUTUBE_CLIENT_SECRET
SOIA_TIKTOK_CLIENT_ID / SOIA_TIKTOK_CLIENT_SECRET
SOIA_KWAI_CLIENT_ID / SOIA_KWAI_CLIENT_SECRET
```

O callback deve apontar para `http://127.0.0.1:8080/api/publisher/oauth/callback/<plataforma>`. O Publisher continua exigindo confirmação explícita antes do upload e da publicação.

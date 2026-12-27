# Baissus

Bot **separado** do Russy e do Ticket Bot (outro aplicativo no Discord, outro token, outro repositório, outro serviço no Railway). Personagem de IA e entretenimento do servidor RUSS. Node 22, discord.js 14, `node:sqlite`. Modelado nas ideias do AurInfer Labs (personagem com perfil, personalidade, conhecimento, memória e "Free Will"), mas feito do zero: não usa nem se conecta ao AurInfer.

## O que faz
- **Conversa com IA**: responde quando alguém menciona `@Baissus` ou responde a uma mensagem dele. Fala no idioma da última mensagem da pessoa, em no máximo ~80 palavras, nunca marca @everyone/@here. `/ask` faz o mesmo por comando.
- **Personagem editável (só Owners)**: `/character show|set|reset` altera Perfil, Personalidade e Conhecimento do servidor, sem novo deploy. Sem Conhecimento cadastrado ele diz que a Staff sabe, em vez de inventar regras.
- **Memória por pessoa**: guarda as últimas conversas e, a cada 10 trocas, anotações curtas geradas pela IA só com o que a pessoa disse sobre si (a instrução proíbe saúde, finanças, política, religião, idade, endereço). `/memory view` mostra e `/memory forget` apaga tudo da pessoa.
- **Economia e jogos (moedas virtuais, sem valor real)**: `/daily` (100 + bônus de sequência), `/balance`, `/leaderboard`, `/give`, `/coinflip`, `/slots`, `/rps`, `/trivia` (pergunta criada pela IA, 4 botões, 50 moedas).
- **Diversão rápida**: `/8ball`, `/ship`, `/roll`, `/joke`.
- **Free Will (só Owners, desligado por padrão)**: `/freewill enable|disable|channel|limits|status`. Com canais definidos, ele puxa assunto sozinho respeitando intervalo (30 min a 24 h), máximo por dia (1 a 24) e nunca fala duas vezes seguidas no mesmo canal.
- **Comandos de Owners**: `/character`, `/freewill`, `/economy grant`. A checagem é pelo cargo `OWNER_ROLE_IDS` (padrão `1578242031212560464`); quem não tem recebe negativa.

## Limites contra abuso e custo
Espera de 6 s por pessoa entre conversas com a IA e `BAISSUS_DAILY_AI_LIMIT` (padrão 60) por pessoa por dia (fuso -03:00). Aposta mínima 10, máxima 5000. Se a IA falhar (429/5xx/tempo), tenta o modelo reserva uma vez e depois avisa a pessoa com uma mensagem simpática, sem consumir o limite diário.

## Configuração (Railway > Variables; nunca coloque chaves no chat ou no código)
Veja `.env.example`. Obrigatórias: `DISCORD_TOKEN`, `CLIENT_ID`. Para a IA: `GEMINI_API_KEY` (Google AI Studio; no plano gratuito o Google pode usar o conteúdo para melhorar os produtos) ou `OPENAI_API_KEY`. Sem chave, a IA fica desligada e jogos e comandos de diversão sem IA continuam funcionando. Monte um volume em `/data` para manter moedas, memória e personagem entre deploys.

## Antes de usar, no Discord
1. Crie um aplicativo/bot **novo** no Developer Portal e convide com o escopo `bot applications.commands`.
2. Permissões: Ver canais, Enviar mensagens, Enviar mensagens em threads, Ler histórico, Incorporar links, Usar comandos de aplicativo. Administrador não é necessário. O bot precisa enxergar os canais onde vai conversar.
3. A conversa por menção usa o evento de mensagens. O Discord entrega o texto das mensagens que mencionam o bot mesmo sem a Message Content Intent; mesmo assim, se a conversa não responder, ligue a intent em Bot > Privileged Gateway Intents e defina `MESSAGE_CONTENT=true`. Não ligue a variável antes do Portal: o Discord recusa o login. `/ask` funciona sem isso.
4. Para o Free Will, use `/freewill channel` para escolher os canais e `/freewill enable`. Nada é enviado sem canais.

## Privacidade
Mensagens para o Baissus e as anotações de memória são enviadas ao provedor de IA configurado. Avise isso na regra do servidor.

## Testes
`npm test` (Discord, Gemini e OpenAI simulados). **Nada foi testado em Discord real nem com a API real do Gemini/OpenAI.** Modelos padrão: `gemini-3.5-flash-lite` com reserva `gemini-3.7-flash` (`BAISSUS_AI_MODEL` e `BAISSUS_AI_FALLBACK_MODEL` trocam); confirme no AI Studio que têm cota gratuita para a sua chave.

## Controle pelo painel do Russy

Com CONTROL_KEY definida (mínimo 16 caracteres, igual à do Russy), este bot abre uma porta HTTP protegida por chave na PORT do Railway. O painel admin do Russy usa essa porta para mostrar o estado, mudar configurações e rodar ações. Sem CONTROL_KEY a porta não é aberta.

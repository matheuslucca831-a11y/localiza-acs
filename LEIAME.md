# Localiza ACS — protótipo

Localização dos tablets dos ACS em tempo real, com pedido de foto e alarme remoto.

```
android/    App do tablet (Kotlin, Android 8+)
supabase/   Banco (migration SQL) + Edge Function "tablet-api"
painel/     Painel do controlador (Next.js + mapa OpenStreetMap)
```

## Como funciona

- **No expediente** (padrão seg–sex, 7h–17h), o app liga o GPS em **alta precisão** e grava um ponto a cada **30 s**.
  Cada ponto vai para uma fila no próprio tablet e só sai dela quando o servidor confirma o recebimento.
  Sem sinal, os pontos ficam guardados e sobem quando a internet volta (até 7 dias).
- **Fora do expediente**, o GPS é desligado e nada de localização é enviado.
  O servidor também descarta qualquer ponto fora do horário (regra nos dois lados).
  O app só consulta comandos a cada 5 min, para o **alarme** funcionar com tablet perdido.
- **Pedido de foto**: o painel cria o comando, e o tablet recebe em até 30 s.
  A tela da câmera abre por cima de tudo e toca um aviso até o ACS tocar na tela.
  O ACS tira a foto (câmera frontal, pode trocar) e envia.
  A foto chega no painel com hora e local. Se ninguém tirar em 10 min, o pedido expira.
- **Alarme**: toca no canal de alarme, no volume máximo e por cima do modo silencioso, por até 3 min.
  Para quando alguém toca em "Parar alarme" no tablet ou quando o controlador para pelo painel.
- O expediente e o intervalo são configurados no painel. Os tablets pegam a mudança na próxima sincronização, sem gerar APK novo.

## 1. Supabase

1. Crie um projeto (ou use um existente) e rode `supabase/migrations/20261205000000_localiza_acs.sql` no **SQL Editor**.
2. Publique a função **sem verificação de JWT**, porque o tablet usa o próprio token:
   ```bash
   supabase functions deploy tablet-api --no-verify-jwt --project-ref vyvgdacjzzoxhawqnwaf
   ```
3. Em **Authentication → Providers → Email**, desligue "Allow new users to sign up".
   Crie os usuários dos controladores em **Authentication → Users → Add user**.
   No protótipo, todo usuário logado é controlador.

## 2. Painel (padrão SIGER RH)

Visual, login e segurança no mesmo padrão do SIGER RH:
- Dois tipos de acesso: **Administrador** (tudo) e **Coordenador** (mapa, foto, alarme e trajeto).
- **Verificação em duas etapas obrigatória** (código do app autenticador). Sem ela, o banco não entrega nenhum dado.
- A sessão sai sozinha depois de um tempo sem uso (padrão 60 min, muda em Administração → Segurança).
- **Auditoria** que ninguém apaga: entradas, consultas de trajeto, pedidos de foto, alarmes, cadastros e mudanças de expediente.
- O histórico de posições só é lido pela função `trajeto()`, que registra quem consultou o trajeto de quem (LGPD).
- CSP com hash por página e cabeçalhos de segurança (`vercel.json`).
- **Publicado na Vercel:** https://localiza-acs.vercel.app (projeto `localiza-acs`, pasta `painel`).
  Cada push na `main` que mexe em `painel/` publica sozinho. As variáveis `NEXT_PUBLIC_SUPABASE_URL` e
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` estão no projeto da Vercel.

Para atualizar um projeto que já roda:
1. No **SQL Editor**, rode, nesta ordem:
   `supabase/migrations/20261206020000_seguranca_painel.sql`,
   `supabase/migrations/20261206030000_sem_internet_e_eventos.sql` e
   `supabase/primeiro_acesso.sql` (com o seu e-mail) e
   `supabase/migrations/20261206040000_unidades.sql` (unidades de saúde de São Sebastião com localização).
2. Publique a função **loc-usuarios**, que cria e gerencia os acessos, com a verificação de JWT desligada.
   Publique também a **tablet-api** atualizada.
3. Rode o painel:
   ```bash
   cd painel
   cp .env.example .env.local     # cole a Publishable key (sb_publishable_...)
   npm install
   npm run dev                    # http://localhost:3000
   ```
4. No primeiro acesso, o painel pede para cadastrar o app autenticador (Google Authenticator, Microsoft Authenticator...).

## 3. App do tablet

1. Em `android/gradle.properties`, troque `TABLET_API_URL` pela URL da sua função:
   `https://vyvgdacjzzoxhawqnwaf.supabase.co/functions/v1/tablet-api` (já preenchido)
2. Abra a pasta `android` no **Android Studio** e use **Build → Build APK(s)**.
   O APK sai em `app/build/outputs/apk/debug/`.
3. Instale nos tablets direto pelo APK (cabo USB, Drive ou pendrive), não pela Play Store.
4. No painel, em **Tablets e expediente**, cadastre o ACS. Vai aparecer um **código de 6 caracteres**, válido por 48 h.
5. No tablet, abra o app, digite o código e libere tudo da lista de permissões:
   - Localização precisa + **"Permitir o tempo todo"** (obrigatórias)
   - GPS ligado (obrigatório)
   - Notificações, câmera, sem economia de bateria, aparecer sobre outros apps e notificação em tela cheia (Android 14+)
   - **Samsung:** coloque também o app em *Configurações → Bateria → Apps que nunca são suspensos*

## Teste rápido

1. Com o tablet cadastrado, dentro do expediente, ande uns minutos. O ponto se move no mapa e "Mostrar o trajeto de hoje" desenha o caminho.
2. Clique em **Pedir foto**. Em até 30 s a câmera abre no tablet, tocando. Tire e envie, e a foto aparece no painel.
3. Clique em **Tocar alarme**, depois em **Parar alarme** no painel ou no tablet.
4. Ative o modo avião por alguns minutos e desative. Os pontos do período sobem de uma vez.
5. Mude o fim do expediente para daqui a 2 min. O app troca a notificação para "Fora do expediente" e desliga o GPS.

## Atualização v0.2 (06/12/2026)

- **Foto recusada:** se o funcionário fechar a tela da câmera (botão Fechar, Voltar ou Início) sem enviar, o painel mostra *Recusado* com o motivo e libera um novo pedido.
  O controlador também pode **cancelar** um pedido em aberto no painel.
- **Expediente por funcionário:** cada tablet pode ter dias e horário próprios (*Tablets e expediente → Expediente*). Quem não tem usa o expediente padrão.
- Fora do expediente o app consulta o servidor a cada 1 min (antes 5), então mudanças de horário e alarmes chegam mais rápido.
- Para atualizar um projeto que já roda a v0.1: rode `supabase/migrations/20261206000000_expediente_por_tablet_e_cancelamento.sql` no SQL Editor
  e publique de novo a função `tablet-api` (com a verificação de JWT desligada).

## Atualização automática do app

- Cada `push` que muda a pasta `android` gera um APK novo no GitHub (versão `0.3.N`, sempre maior que a anterior)
  e publica um `versao.json` junto, no mesmo release.
- O app confere esse arquivo a cada 3 h (ou no botão **Procurar atualização**), baixa o APK e instala.
  No Android 12+ a instalação é silenciosa; nos mais antigos aparece uma notificação "toque para instalar".
- Requisitos:
  - os segredos `KEYSTORE_BASE64` e `KEYSTORE_PASSWORD` cadastrados no GitHub (veja `chave-assinatura/LEIA-ME.txt`).
    Sem a chave fixa, o `versao.json` não é publicado e nada se atualiza;
  - no tablet, o item **Instalar atualizações automáticas** liberado;
  - o repositório **público**, porque o tablet baixa sem login.

## Sem internet, localização desligada e modo protegido

- **Sem internet:** o app continua gravando os pontos no tablet (até 7 dias) e envia tudo quando a conexão volta.
  Cada ponto vai marcado como *guardado sem internet*, e o painel mostra esses trechos e o aviso "Sem internet de hh:mm a hh:mm".
- **Localização desligada no expediente:** o app registra a hora em que foi desligada e religada, avisa o painel
  e deixa uma notificação fixa no tablet pedindo para religar.
- **Impedir que desliguem (modo protegido):** um app comum não consegue travar a localização nem os dados móveis.
  Para isso o app precisa ser o **dono do aparelho** (*device owner*):
  1. Faça backup e **resete o tablet** (Configurações → Sistema → Redefinir). Na configuração inicial, **não** adicione conta Google.
  2. Ative as Opções do desenvolvedor e a Depuração USB, ligue o tablet no computador.
  3. Instale o APK e rode:
     ```
     adb install LocalizaACS.apk
     adb shell dpm set-device-owner br.org.fspss.localizaacs/.AdminReceiver
     ```
  4. Depois disso pode adicionar a conta Google e os outros apps normalmente.

  No modo protegido o app: mantém a localização sempre ligada (religa sozinho no Android 11+), bloqueia o modo avião,
  as configurações de rede móvel e a mudança de data/hora, impede a desinstalação e libera sozinho as permissões.
  **Limite:** em alguns modelos o atalho de dados móveis do painel rápido continua funcionando; nesse caso o
  tablet fica sem internet, mas os pontos continuam sendo guardados e sobem depois.
  Para tirar o modo protegido (com o aparelho ligado no computador):
  ```
  adb shell am broadcast -a br.org.fspss.localizaacs.SAIR_MODO_PROTEGIDO -n br.org.fspss.localizaacs/.SairModoProtegidoReceiver
  ```
  Esse comando só funciona pelo computador (adb); o ACS não consegue fazer isso pelo tablet.

## Unidades de saúde

- As 49 unidades da lista da FSPSS (nome, telefone e endereço) já vêm cadastradas.
  A posição de 45 delas veio do OpenStreetMap; 4 ficaram sem posição (Centro Gestacional, Centro de Saúde II,
  USF Pontal da Cruz e Centro de Especialidades Costa Norte).
- Todas aparecem como **aproximadas**. Em *Administração → Unidades*, abra cada uma, clique (ou arraste o marcador)
  no lugar exato e toque em **Posição conferida**.
- No cadastro do tablet, a unidade é escolhida da lista (digite e escolha). O mapa mostra as unidades
  (botão **Unidades**) e o detalhe do tablet mostra a que distância o ACS está da unidade dele.

## Envio pelo banco (custo fixo)

- O envio periódico do tablet (pontos, ocorrências, bateria e pedidos) vai direto para a função do banco
  `tablet_sincronizar` (migration `20261207000000_sincronizar_pelo_banco.sql`). O Supabase não cobra essas chamadas
  por unidade, ao contrário da Edge Function.
- A função confere o token do tablet, aplica o expediente e grava tudo do mesmo jeito que a Edge Function.
  Só o papel público (chave publishable) pode chamá-la, e sem o token de um tablet ativo ela não faz nada.
- Cadastro do tablet, fotos e status de pedido continuam na Edge Function `tablet-api` (são poucas chamadas).
- Se a função ainda não existir no servidor, o app usa a Edge Function como antes e tenta de novo depois de 30 min.

## Cadastro protegido

- Código de cadastro com **8 caracteres** (ex.: `K7M2-QX9P`), válido por **no máximo 24 h** e de uso único
  (o banco corta qualquer validade maior e recusa códigos de outro tamanho).
- Cada endereço de internet pode errar o código **5 vezes em 15 min**; depois fica bloqueado até passar o tempo.
- Com **300 erros em 15 min** no total (ataque de muitos endereços), o cadastro pausa para todos por alguns minutos.
  A partir de 30 erros em 15 min, aparece "Muitas tentativas de cadastro erradas" na auditoria.
- Os endereços ficam guardados só como hash (não dá para saber qual era) e são apagados depois de 1 dia.
- O app cadastra pela função do banco `tablet_registrar`; a Edge Function usa a mesma regra
  (`registrar_tablet_interno`). Cada ativação aparece na auditoria como "Tablet ativado no aparelho".

## Guarda dos dados e resumo mensal

| Dado | Prazo | Como é apagado |
|---|---|---|
| Posições (trajeto) | 90 dias | `limpar_dados_antigos()` todo dia às 00:15 (pg_cron) |
| Fotos | 90 dias | Edge Function `tablet-api`, a cada foto recebida (até 50 vencidas por vez, arquivo + linha) |
| Ocorrências e pedidos | 1 ano | `limpar_dados_antigos()` |
| Resumo mensal | sem prazo | — (só totais, sem trajeto) |
| Auditoria | sem prazo | não pode ser apagada |

- Antes de apagar as posições, a limpeza gera o **resumo mensal** de cada mês encerrado (tabela `resumo_mensal`):
  dias com registro, horas com localização, horas fora da unidade (> 200 m), km percorridos, horas sem internet e
  vezes com GPS desligado.
- No painel: **Resumo mensal** (administrador e coordenador). O mês em andamento é calculado na hora. Cada consulta vai para a auditoria.
- Se o `pg_cron` não estiver ativo, ative em *Integrations → Cron* no Supabase e rode de novo o último bloco da migration
  `20261207010000_guarda_e_resumo_mensal.sql`. Para rodar a limpeza na mão: `select public.limpar_dados_antigos();`

## Limitações do protótipo / próximos passos

- **Bateria:** GPS em alta precisão a cada 30 s gasta bastante. Teste um dia inteiro num tablet.
  Se não aguentar, aumente o intervalo no painel (60 s já ajuda muito).
- **Atraso dos comandos:** chegam em até 30 s, porque o tablet consulta a cada envio.
  Para chegar na hora, o próximo passo é usar push do Firebase Cloud Messaging.
- **Desinstalação:** para o ACS não desinstalar nem forçar a parada, instale o app como *device owner*
  (tablet resetado, via `adb`) ou use um MDM.
- O token do tablet fica nas preferências do app. Para produção, use `EncryptedSharedPreferences`.
- Precisa do Google Play Services, que os tablets Samsung e a maioria dos outros já têm.
- **LGPD:** antes de colocar em produção, aprove uma norma interna da FSPSS sobre o uso, e os ACS precisam ser informados.
  A notificação fixa no tablet mostra quando a localização está ativa.

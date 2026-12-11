# Ficha de Lexo’h

A Bíblia de Antaroth confirma a classe Prometida no dossiê § 6.2 e na anotação de 14/08 sobre Ataque Oportuno. A implementação usa o PDF oficial *sistema torres.pdf*, atualizado no Drive em 15/09/2026, e a aba Prometida de *Classes Torres*, atualizado em 20/11/2026. Foram consultados em 02/12/2026. A ficha começa sem nível, atributos, saldos, inventário ou registros de campanha preenchidos.

## Progressão implementada

| Nível | BP | Máximo de Bruma | Neste nível |
| --- | ---: | --- | --- |
| 1 | 2 | 8 + INT | Dados de Bruma, Ataque Oportuno 1d8, Astúcia, Sorrateira I |
| 2 | 2 | 8 + INT | Arma de fumaça, Celeridade (12 m terrestres) |
| 3 | 2 | 9 + INT | Sentinela nublado, Sorrateira II (vantagem), Ataque Oportuno 2d6 |
| 4 | 3 | 9 + INT | Apunhalar I, aumento de atributo I |
| 5 | 3 | 9 + INT | Nevoeiro, Ataque adicional, Ataque Oportuno 2d8 conforme o texto do nível |
| 6 | 3 | 10 + INT | Emboscada, Crime passa a somar AGI e INT |
| 7 | 4 | 10 + INT | Semi-transparente, Apunhalar II |
| 8 | 4 | 10 + INT | Aumento de atributo II |
| 9 | 4 | 11 + INT | Bênção do mar, Usurpar |
| 10 | 5 | 11 + INT | Membros dissipados |
| 11 | 5 | 11 + INT | Intangível |
| 12 | 5 | 12 + INT | Aumento de atributo III |
| 13 | 6 | 12 + INT | Névoa serena |
| 14 | 6 | 12 + INT | Favorecer o silêncio |
| 15 | 6 | 13 + INT | Enevoar-se |

No nível 1, Vida máxima usa 26 + VIG. Nos demais, informe o Vigor de cada nível ou lance os PV máximos manualmente. Corrupção máxima é 10 + CAR. Defesa é 12 + AGI. Luta, Crime e Furtividade são proficiências obrigatórias, com 6 + INT adicionais. Os ajustes de atributo registrados pelo jogador têm prioridade. A ficha não distribui os pontos concedidos nos níveis 4, 8 e 12.

O gasto em Ataque Oportuno é acumulado por turno. A ação **Próximo turno** repõe o limite e libera a reação do novo turno, sem recuperar Bruma. Marque as reações comuns nos ajustes de combate quando usar Esquiva ou Bloqueio. O descanso longo exige confirmação das condições da p. 8 do PDF e recupera a Bruma e usos indicados pela classe. A jogadora confirma circunstâncias como cobertura, acerto, materiais, interlúdio, ataque ao corpo físico ou eliminação de um alvo. A ficha calcula custos, rolagens, limites e resultados que independem da ficção.

## Divergências e arbitragem

- A tabela só nomeia Ataque Oportuno II no nível 3. Os parágrafos da classe dão 2d6 no nível 3 e 2d8 no nível 5, ambos chamados de grau II. A Bíblia conserva as duas redações. A ficha usa os dois marcos como padrão e permite fixar o dano em **Ajustes de combate**.
- O PDF geral prescreve Defesa + BP para Esquiva. A Prometida descreve 12 + Reflexos. A ficha usa a fórmula de classe por padrão, com opção pela regra geral. A proficiência e as condições de reação do PDF continuam aplicáveis.
- A ficha interpreta Sorrateira I como dois BP no total de Furtividade. A vantagem entra no nível 3. Quando a sobrecarga impõe desvantagem ao atributo usado em Furtividade, escolha o modo definido pela mestra.
- A capacidade normal do inventário é 6 + FOR, com ajuste manual, e a sobrecarga permite até dois espaços extras. Acima da capacidade normal, o deslocamento de Celeridade passa de 12 m para 6 m, ou à metade do valor manual. A desvantagem em FOR, AGI e VIG também se aplica ao teste de Crime da Emboscada, que inclui AGI.
- Para Machucar, cada dado gasto acrescenta 1d8 + INT. O limite de BP vale para esse efeito. A ficha calcula a DT para perceber a armadilha com Crime e mostra as DTs e durações descritas por efeito. A seleção pressupõe os materiais confirmados e não os retira de um inventário por conta própria.
- Apunhalar II menciona um uso por descanso longo e não declara um gasto próprio de Bruma. O controle registra o uso e a duração do desmaio. A mestra decide como combinar o Sangramento opcional com Apunhalar I e seu custo explícito de dois dados.
- A classe não especifica arredondamento de dano ímpar em Semi-transparente, duração para Nevoeiro e Favorecer o silêncio ou parâmetros adicionais de Enevoar-se. A ficha exibe metade exata de um dano informado, registra os custos conhecidos e deixa a aplicação desses efeitos a cargo da mestra.

## Dados, importação e futura conta

O identificador é `lexoh` e o documento usa `lexohVersion: 1`. Abre e salva localmente, com histórico e cópia preventiva antes de confirmar importação ou recuperação. A exportação incorpora código, selo, estilos, fontes e snapshot no HTML offline. O estado da cópia offline dura a sessão até ser reexportado.

O importador aceita snapshots HTML/JSON de Antaroth do mesmo personagem e o formato legado reconhecível com identificação de Lexo’h. No HTML, só lê texto de um único bloco `script#embedded-data`, sem executar o arquivo. Campos antigos sem correspondência ficam no legado armazenado. A conversão foi testada com dados fictícios. Um arquivo com outra estrutura precisa de conferência antes de ser convertido.

## Cadastrar e vincular a conta

A migração `20261202120000_antaroth_lexoh_schema.sql` está aplicada no Supabase oficial e a entrada por senha usa o projeto já configurado para Eblis e Nyara. A sincronização de Lexo’h começa após o vínculo da conta.

1. No painel **Authentication → Users → Add user → Create new user**, use **`lexoh@antaroth.invalid`**. Defina a senha diretamente no painel e marque **Auto Confirm User**. Mantenha cadastro público e login anônimo desativados.
2. No **SQL Editor** do projeto Antaroth, execute o bloco abaixo. Ele localiza a conta confirmada pelo identificador interno e só vincula uma ficha que ainda esteja sem titular.

   ```sql
   begin;
   do $$
   declare
     account uuid;
   begin
     select id into strict account from auth.users
     where lower(email) = 'lexoh@antaroth.invalid'
       and email_confirmed_at is not null and not is_anonymous;
     if exists (select 1 from public.antaroth_sheets where owner_id = account) then
       raise exception 'A conta já possui uma ficha vinculada';
     end if;
     if exists (
       select 1 from pg_auth_members
       where roleid = 'antaroth_sync_admin'::regrole and member = current_user::regrole
         and grantor = current_user::regrole
     ) then
       raise exception 'Já existe uma concessão direta do papel administrativo';
     end if;
     perform set_config('antaroth.lexoh_account', account::text, true);
   end $$;
   grant antaroth_sync_admin to current_user with set true granted by current_user;
   set local role antaroth_sync_admin;
   select antaroth_private.transfer_sheet(
     'lexoh', null, current_setting('antaroth.lexoh_account')::uuid,
     true, 'Vínculo inicial de Lexo’h'
   );
   reset role;
   revoke antaroth_sync_admin from current_user granted by current_user;
   commit;
   ```

3. Selecione Lexo’h no site e entre apenas com a senha. Preencha um campo e confira **Salvo na nuvem** em **Arquivo**. Em outro dispositivo, entre com a mesma senha e confirme que o campo aparece. O primeiro acesso a uma ficha vazia indica revisão zero. A edição local permanece disponível em **Continuar neste dispositivo**.

## Testes

`node --test tests/lexoh-rules.test.mjs` exercita progressão, rolagens, custos, limites e legado. `python tests/test_lexoh.py -v` serve o site em subdiretório com dados fictícios e testa layout, roda, teclado simulado, importação e reabertura offline. Repita com `ANTAROTH_TEST_BROWSER=webkit`. O SQL `tests/antaroth-lexoh.sql` roda com as migrações e o stub de Auth em PostgreSQL descartável.

A suíte `python tests/test_nyara_sync_browser.py -v` exercita a autenticação, a fila offline, a resolução de conflitos e a recuperação remota de Nyara e Lexo’h. Use os binários de Auth, PostgREST e PostgreSQL da [instância local descartável](validacao-supabase-local.md). Os testes mobile simulam as telas, o toque e o teclado nos motores Chromium e WebKit.

# As Torres de Antaroth

A roda ritualística seleciona um dos seis personagens. Abrir a ficha é uma ação separada. Consulte o [README](README.md) para executar o site e o [ROADMAP](ROADMAP.md) para acompanhar o projeto.

## Ordem de decisão

1. **Proteção e autorização.** Preserve os dados dos jogadores, o sigilo, o trabalho existente e as permissões efetivas do Codex e do banco. Havendo risco para fichas, aplique [antaroth-data](.agents/skills/antaroth-data/SKILL.md) primeiro. Exija autorização específica para escrever ou migrar no Supabase oficial, excluir dados ou históricos, reinicializar armazenamento, executar Git destrutivo, fazer push, merge, deploy ou publicar.
2. **Intenção do usuário.** Confirme o objetivo, o escopo e as restrições antes de editar. Confira o estado do Git e restrinja a mudança ao que foi pedido. Se um requisito conflitar com a proteção dos dados, preserve as informações e busque uma forma segura de atender ao pedido.
3. **Regras e campanha.** Use as fontes autorizadas da mestra. Preserve lacunas, arbitragens e ajustes explícitos. Quando a tarefa envolver regras, classe, progressão ou dados da campanha, consulte [antaroth-rules](.agents/skills/antaroth-rules/SKILL.md).
4. **Direção artística.** Preserve a composição aprovada da roda e a identidade própria de cada personagem. Use [antaroth-design](.agents/skills/antaroth-design/SKILL.md) nas escolhas visuais, [antaroth-motion](.agents/skills/antaroth-motion/SKILL.md) para animações e gestos e [antaroth-mobile](.agents/skills/antaroth-mobile/SKILL.md) para as condições de uso no celular.
5. **Método e evidências.** Atue como Maestro. Resolva tarefas simples diretamente. Aplique [antaroth-maestro](.agents/skills/antaroth-maestro/SKILL.md) quando a tarefa exigir coordenação, planejamento ou investigação mais ampla. Escolha as skills pelo catálogo e carregue somente as pertinentes. Valide pelo ponto de entrada afetado e use [antaroth-quality](.agents/skills/antaroth-quality/SKILL.md) quando houver revisão, aceite ou seleção de suítes.

## Contratos do projeto

- Mantenha o site estático, com HTML semântico, CSS e módulos JavaScript nativos, caminhos relativos e suporte ao subdiretório do GitHub Pages. O catálogo público fica em `data/`, a apresentação em `css/` e o comportamento em `js/`. Preserve os IDs dos personagens, a separação entre arte da roda, seleção e abertura e as fichas HTML individuais com componentes compartilhados.
- Preserve as fichas anteriores e a edição offline. Use o [contrato de sincronização](docs/arquitetura-sincronizacao.md) e as decisões por personagem quando trabalhar com a integração. Os backups JSON e HTML usam um snapshot versionado. O HTML exportado roda de forma independente.
- Mantenha acessibilidade no desktop e no celular, incluindo semântica, contraste, teclado, foco, toque e preferência por movimento reduzido. Preserve estados vazios claros. Valide por HTTP mudanças no site e siga a [matriz de verificação](.agents/skills/antaroth-quality/references/verificacao.md) para os fluxos afetados.
- Mantenha fichas privadas, backups, arquivos importados, dados dos jogadores e credenciais fora do Git, da raiz servida e dos artefatos públicos. Mantenha senhas, tokens de sessão e chaves privilegiadas fora do código, dos logs e das exportações. Em testes, use dados fictícios e origens, perfis e serviços descartáveis. Aplique as proteções a todas as ferramentas.

# Especificação de Segurança Firestore (Spark) – ADNS Gestão da Igreja

## 1. Modelo de Segurança no Plano Spark

Sem Cloud Functions ou Firebase Admin SDK, a segurança é garantida pelas regras do Firestore com **envio público cego (write-only)** e **análise anti-duplicidade exclusivamente na Secretaria autenticada**:

1. **Zero Leitura Pública:** Visitantes não autenticados nunca executam `get` nem `list` em `families`, `members`, `auditLogs`, `admins` ou `registrations`.
2. **Status `PENDENTE` Imposto pelo Servidor do Firestore:** Visitantes só podem criar documentos em `families` e `members` com `status == 'PENDENTE'` e `lgpdConsent == true`. Qualquer tentativa de enviar `APROVADO`, `REJEITADO` ou campos administrativos resulta em `PERMISSION_DENIED`.
3. **Limite Estrutural de Filhos e Integrantes na Regra:**
   - `families.submittedChildrenCount` deve ser inteiro entre `0` e `10`.
   - Em `INDIVIDUAL`, `submittedChildrenCount == 0`.
   - Cada documento em `members` exige `memberId == familyId + '_' + string(slotIndex)` na criação pública, onde `slotIndex` é inteiro entre `0` e `11` (`0` = Responsável, `1` = Cônjuge, `2..11` = no máximo 10 filhos).
4. **Proibição de Auto-Privilégio em `/admins`:**
   - Somente o administrador bootstrap (`joao.amor96@gmail.com` com `email_verified == true`) ou um `ADMIN_GERAL` ativo pode criar/editar/excluir documentos em `/admins`.
   - Usuários comuns não conseguem escrever em `/admins`, e administradores não podem editar o próprio documento para elevar perfil ou reativar a própria conta.
5. **Estado Civil e Data do Casamento com Preservação de Legado:**
   - Em novos envios públicos, `RESPONSAVEL` e `CONJUGE` exigem `maritalStatus` em `['Solteiro(a)', 'Casado(a)']` (`CONJUGE` sempre `'Casado(a)'`), e `marriageDate` só pode ser preenchida quando `maritalStatus == 'Casado(a)'`.
   - Registros existentes antigos podem permanecer sem `maritalStatus` ou `marriageDate` até atualização pela Secretaria.
6. **Preservação de Dados Existentes (`/registrations`):**
   - Documentos existentes em `/registrations` permanecem preservados sob acesso exclusivo de administradores (`isAdmin()`).

## 2. "Dirty Dozen" Payloads (Vetores de Ataque Bloqueados)

1. Visitante tenta criar família ou membro com `status: 'APROVADO'`.
2. Visitante tenta criar registro com `lgpdConsent: false`.
3. Visitante tenta injetar campos extras (`isAdmin: true`, `reviewedByUid`).
4. Visitante tenta listar ou ler `/families`, `/members` ou `/registrations`.
5. Visitante tenta criar mais de 10 filhos (`slotIndex: 12` ou `submittedChildrenCount: 15`).
6. Visitante tenta criar membro com `slotIndex: 0` e `familyRole: 'FILHO'` ou `memberId` arbitrário sem vínculo com `familyId`.
7. Visitante tenta criar membro órfão sem documento pai correspondente em `/families`.
8. Visitante tenta atualizar (`update`) ou excluir (`delete`) qualquer registro.
9. Usuário autenticado comum tenta ler `/members` ou `/families`.
10. Usuário comum tenta criar seu próprio UID em `/admins/{uid}` com `role: 'ADMIN_GERAL'`.
11. Secretário (`SECRETARIO`) tenta alterar o próprio registro em `/admins/{uid}` para `ADMIN_GERAL`.
12. Administrador tenta alterar ou excluir registro imutável em `auditLogs`.

# SantéConnect · Espace Centre

## Audit avant migration

Base Git b50d142, schéma Supabase public et interface web. Le site de référence décrit des parcours de soins et de continuité hors réseau. L’espace Centre est une extension indépendante.

| Module | État initial | Écart |
| --- | --- | --- |
| Dossier et consultation | Partiel | Patients du jour, brouillon, ordonnance et analyses dans care-flow. Recherche par identifiant, constantes, clôture et correction historisée à ajouter. |
| Hospitalisation | Manquant | Créneaux de consultation uniquement. Lits, services et séjours à gérer. |
| Pharmacie | Partiel | Demandes de préparation existantes. Stock, mouvements et écarts absents. |
| Caisse | Partiel | Transactions et ancienne route CMI. Encaissements locaux, devises, reçus et export à ajouter. |
| Rapports par centre | Manquant | Récapitulatifs par compte et fréquentation du site. |
| Annuaire vérifié | Partiel | Profils et localisation existants. Contrôle documentaire et publication vérifiée à créer. |
| Téléconsultation | Partiel | Agenda, notifications et ordonnances. Demande dédiée, validation, appel et suivi sécurisé à ajouter. |
| Équipe et centres | Partiel | Invitations de cabinet et rôles par compte. Aucune isolation par centre. |
| PWA hors ligne | Partiel | Manifeste et icônes. Aucun service worker ni file IndexedDB. |

## Plan de migration

1. Ajouter des tables protégées et un RPC transactionnel. Aucun rattachement automatique des dossiers historiques. Les comptes existants restent la référence d’identité.
2. Monter /api/centres derrière le contrôle JWT et le contrôle de session existants. Appliquer les droits au niveau de la base. Seul le serveur appelle le RPC.
3. Ajouter /centre.html et un accès depuis l’espace connecté. Mettre en cache uniquement les ressources statiques de cet espace. Chiffrer les données locales et les opérations en attente.
4. Tester une base isolée avec des comptes fictifs, vérifier les droits, la concurrence et la reprise. Préparer la migration pour une préproduction avant ouverture aux équipes. En cas de retrait, désactiver le point d’entrée et conserver l’historique.

Les anciens parcours restent accessibles. Les nouveaux dossiers sont propres au centre choisi. Les paiements en ligne restent en attente.

## Vérification manuelle

1. Exécuter `npm ci`, `npm run build` et `npm test` avec Node 22.13 ou plus récent. Les tests utilisent PostgreSQL en mémoire et le jeu fictif `test/fixtures/centres.sql`. Ne jamais charger ce jeu sur Supabase. Les fichiers JS générés sont livrés avec les sources TypeScript pour les déploiements statiques.
2. En préproduction, appliquer `supabase/migrations/20261227220000_centre_workspace.sql` après les migrations existantes. Utiliser les variables Supabase et JWT habituelles. Ouvrir `/centre.html` sur HTTPS ou localhost. Créer deux centres avec un super administrateur et inviter un médecin dans un seul. Tester le lien avec un autre compte puis le bon compte. Vérifier que le second centre reste inaccessible.
3. Dans Équipe, soumettre les justificatifs PDF du centre et du médecin. Le super administrateur télécharge chaque pièce, la contrôle puis valide. Vérifier l’annuaire avec un patient. Demander une téléconsultation, confirmer un créneau de 30 minutes, vérifier le lien d’appel et associer la demande à la consultation du bon patient. Ouvrir le lien de suivi avec le patient puis le révoquer et vérifier le refus.
4. Ouvrir chaque coffre une première fois en ligne. Choisir une phrase secrète distincte du mot de passe de connexion. Créer un produit et un lit. Couper le réseau, recharger la page et rouvrir le coffre. Créer un dossier, rechercher le patient par téléphone, saisir les constantes et clôturer la consultation. Enregistrer une sortie de stock, une facture et un règlement. Vérifier la file après fermeture et réouverture de l’onglet.
5. Rétablir le réseau. Vérifier la disparition des opérations en attente, le reçu imprimable, le solde, le stock et l’export CSV. Corriger le diagnostic avec un motif. Contrôler dans Rapports les valeurs avant et après, l’auteur et l’heure serveur. Simuler deux sorties sur la même version de stock depuis deux appareils. Contrôler le conflit et le journal gestionnaire. Comparer les valeurs, retirer l’opération refusée puis ressaisir si nécessaire.

## Limites et fonctionnement

- Les professionnels doivent disposer de l’autorisation de soins SantéConnect. Pour les assistants et infirmiers, elle dépend du médecin référent. Le gestionnaire du centre accède au journal. Les assistants et laboratoires voient les références des consultations, les pharmacies voient aussi l’ordonnance.
- Pour une téléconsultation, le numéro de téléphone doit correspondre au dossier et le compte patient doit être compatible avec le rattachement antérieur. Le médecin vérifie l’identité avant la première association. Un numéro partagé ne suffit pas à établir l’identité.

- Chaque message de synchronisation porte un identifiant unique. Le serveur sérialise les écritures par centre, contrôle la version et conserve les refus métier. Une interruption réseau laisse la file locale intacte. La reprise automatique nécessite la page ouverte et le coffre déverrouillé. Les corrections et les ajustements sont conservés dans le journal protégé par déclencheur. Un administrateur PostgreSQL reste capable de modifier le schéma.
- Le coffre est chiffré avec AES-GCM et une clé dérivée de la phrase secrète. Les identifiants de centre, le rôle et l’empreinte de session servent à retrouver le coffre. La déconnexion verrouille l’accès et conserve les opérations chiffrées. Une phrase perdue ou une suppression des données du navigateur rend les opérations locales irrécupérables. La révocation distante est vérifiée à la reconnexion.
- Les comptes de centre sont distincts des dossiers historiques. Le gestionnaire initie les invitations et le super administrateur valide la publication. Les liens de suivi expirent après six mois, exigent le compte patient d’origine et affichent la version courante de la consultation. Les ordonnances sont saisies par le médecin. Aucun diagnostic automatique ni signature électronique qualifiée.
- La caisse utilise une devise par centre, sans conversion. Les documents de caisse sont des justificatifs internes. Les contrôles cliniques, documentaires, fiscaux et de confidentialité restent à valider avant utilisation réelle. Les instantanés complets sont destinés à des centres pilotes de taille limitée.

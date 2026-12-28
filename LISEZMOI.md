# Panier

*In English: [README.md](README.md)*

Des listes partagées pour toutes les commissions : épicerie, quincaillerie, papeterie. Panier se souvient où chaque
chose s'achète et à quel prix, puis prépare la tournée : où arrêter, et quoi prendre à chaque arrêt. Même compte et
mêmes groupes que les autres apps de [descaps.ca](https://potluck.descaps.ca/). Sans publicité.

- **Tapez ou collez** : « 2 L de lait », ou tous les ingrédients d'une recette.
- **Préparez la tournée** : comparez un, deux ou trois arrêts, avec le coût et ce qui devrait attendre.
- **Au magasin** : les rayons dans l'ordre où vous les parcourez (glissez pour changer).
- **Hors ligne** : l'app s'ouvre et fonctionne sans réseau ; les changements partent au retour et se fusionnent.
- **Spéciaux** : collez les lignes d'une circulaire ; chaque prix est comparé à ceux déjà vus.
- **Partagé** avec des personnes invitées par courriel, ou avec un groupe de Potluck, un sous-groupe ou certains membres.
- **« Mon compte »** est la même page que dans les autres apps de descaps.ca : chacun y choisit la photo que Panier montre
  dans son menu, et la langue.
- **Ouvert** : une petite API à jetons, pour Home Assistant ou Siri.

## L'essayer sur son ordinateur

```bash
npm run dev
```

Ouvrez http://localhost:8792 et connectez-vous avec alex@example.test ou sacha@example.test : le code s'affiche sur la
page, aucun courriel n'est envoyé. La première installation est décrite dans le README anglais.

## Déploiement automatique

Chaque fusion dans `main` est déployée par GitHub Actions (la tâche `deploy` de `.github/workflows/tests.yml`) une fois
les tests réussis. `npm run deploy` fonctionne toujours à la main. Le dépôt a besoin de ces secrets Actions :
`CLOUDFLARE_API_TOKEN` (permissions : Cloudflare Pages Edit et D1 Read) et `CLOUDFLARE_ACCOUNT_ID`, plus
`WRANGLER_TOML`, le contenu de votre `wrangler.toml` : après avoir modifié ce fichier, lancez
`gh secret set WRANGLER_TOML < wrangler.toml`.

Les migrations restent manuelles : appliquez une nouvelle migration avec `npm run db:remote` avant de fusionner. Une
fusion qui en apporte une n'est pas déployée tant qu'elle n'est pas appliquée ; relancez ensuite la tâche échouée.

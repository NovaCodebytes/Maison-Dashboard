# Maison pour iPad

Tableau de bord installable avec météo, notes et calendrier hebdomadaire. Touchez un créneau pour créer une tâche avec début et fin. Le trait rouge suit l’heure locale. Touchez une tâche pour la modifier ou la supprimer.

## Publier sur GitHub Pages

1. Créez un dépôt GitHub et ajoutez **tout le contenu** de ce dossier à sa racine, y compris le dossier caché `.github`. La branche principale doit s’appeler `main`.
2. Dans Settings → Pages → Build and deployment → Source, choisissez **GitHub Actions**.
3. Le workflow publie le site à chaque envoi sur `main`. Vous pouvez aussi le lancer depuis Actions → Publier Maison sur GitHub Pages → Run workflow.
4. L’adresse apparaît dans Settings → Pages après le déploiement.

Le site fonctionne immédiatement avec des profils locaux. Pour de vrais comptes synchronisés, configurez Supabase ci-dessous avant de relancer le workflow.

## Activer les comptes synchronisés

1. Créez un projet Supabase. Dans SQL Editor, exécutez le fichier `supabase.sql` une seule fois.
2. Dans Authentication → URL Configuration, réglez Site URL sur l’adresse HTTPS de votre site GitHub Pages, avec son chemin de dépôt et le `/` final. Vérifiez aussi que l’URL de retour autorisée correspond à cette adresse.
3. Dans GitHub, ouvrez Settings → Secrets and variables → Actions → Variables. Ajoutez `SUPABASE_URL` avec l’URL du projet, par exemple `https://xxxxx.supabase.co`, puis `SUPABASE_KEY` avec la clé **publishable** ou **anon** publique. N’utilisez jamais une clé service_role ou secrète.
4. Relancez le workflow dans Actions. Le fichier de configuration public est généré pendant le déploiement.
5. Sur le site, ouvrez Mon profil → Compte. Créez votre compte et confirmez votre e-mail si Supabase le demande. Connectez-vous ensuite. La session est conservée et renouvelée automatiquement tant que le navigateur conserve ses données et que le service l’autorise.

Les profils locaux restent propres à chaque navigateur. Avec Supabase, chaque compte accède uniquement à ses données grâce aux règles RLS. En cas de conflit entre appareils, le site propose de choisir une version. Les données sont aussi conservées localement pour une utilisation hors ligne. Une déconnexion explicite est disponible dans Mon compte.

## Installer sur iPad

Ouvrez l’adresse HTTPS dans Safari, puis Partager → Sur l’écran d’accueil. Lancez Maison depuis son icône pour une fenêtre autonome. Sur iPad, Maison n’active pas le plein écran natif qui peut afficher une croix par-dessus la navigation. Ajoutez-la à l’écran d’accueil pour l’ouvrir comme une app. Le bouton Accueil reste accessible dans la barre du haut. Dans Réglages, vous pouvez demander de garder l’écran allumé si le navigateur le permet.

La météo utilise Open-Meteo et nécessite Internet. Touchez la ville pour la changer. La localisation demande l’autorisation du navigateur.

## Limites et sauvegardes

Aucune session ne peut être garantie éternelle. L’effacement des données du site, une révocation ou une expiration côté service peuvent demander une nouvelle connexion. Sur un appareil partagé, protégez l’accès à l’iPad. Réglages → Exporter permet de conserver une copie JSON.

GitHub Pages héberge les fichiers statiques. Le serveur Python fourni est une autre option pour un hébergement personnel et n’est pas utilisé par Pages. Pour un essai local avec comptes Python, lancez `python3 server.py`, puis ouvrez `http://localhost:8000`. Pour un hébergement public de ce serveur, configurez un proxy HTTPS, `MAISON_ORIGIN` avec l’origine HTTPS, `MAISON_SECURE_COOKIE=1` et un stockage persistant pour `MAISON_DB`. Le serveur Python est une base de démonstration à sécuriser avant une mise en production.

## Envoyer les fichiers avec Git

Depuis le dossier extrait, pour un nouveau dépôt GitHub vide, remplacez l’adresse ci-dessous par celle de votre dépôt :

```sh
git init -b main
git add -A
git commit -m "Ajouter Maison"
git remote add origin https://github.com/VOTRE-COMPTE/VOTRE-DEPOT.git
git push -u origin main
```

# Le Maquis
Causerie anonyme, jeux (Morpion, Pierre-Feuille-Ciseaux, Awalé, Quiz Nouchi) et Gbairai.

## Essayer sur ton PC
1. Installer Node.js (version LTS) depuis nodejs.org
2. Dans ce dossier : `npm install` puis `npm start`
3. Ouvrir http://localhost:3000 dans une fenêtre normale ET une fenêtre privée pour causer « avec toi-même »

## Mettre en ligne (pour tes amis)
1. Créer un dépôt sur github.com et y envoyer ces fichiers
2. Sur render.com (ou un hébergeur Node équivalent) : New > Web Service > choisir le dépôt
3. Build : `npm install` — Start : `npm start`
4. Ajouter la variable ADMIN_KEY (un long mot de passe) pour modérer
5. Partager le lien https obtenu

Installer comme une appli : iPhone/iPad (Safari) Partager > « Sur l'écran d'accueil » ; Android/PC (Chrome) menu > « Installer ».

## Modération
- /admin/liste?cle=TA_CLE puis /admin/supprimer?cle=TA_CLE&id=...
- Signalements venant de 3 connexions différentes : gbairai masqué, ou personne suspendue 24 h.
- Mots interdits : liste BAD_WORDS dans server.js

## Limites de cette première version
- Anonyme entre utilisateurs, pas pour l'hébergeur (qui voit les adresses IP).
- Les gbairai sont dans data.json : sur un hébergement gratuit, ils peuvent disparaître au redémarrage. Prévoir une base de données ensuite.
- Blocages et suspensions sont oubliés au redémarrage ; l'âge n'est que déclaré.
- Les suspensions visent une connexion : des gens sur le même Wi-Fi ou réseau mobile peuvent être touchés.
- Un seul serveur. Avant un grand lancement, renseigne-toi sur la déclaration des données personnelles auprès de l'ARTCI.

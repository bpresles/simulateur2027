# Polices auto-hébergées

Les fichiers WOFF2 de ce répertoire proviennent de la feuille de styles Google Fonts suivante :

<https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..700&display=swap>

- **Archivo**, style normal, axes `wdth` 62–125 et `wght` 100–900 : sous-ensembles `vietnamese`, `latin-ext` et `latin`.
- **Source Serif 4**, styles normal et italique, axes `opsz` 8–60 et `wght` 400–700 : sous-ensembles `cyrillic-ext`, `cyrillic`, `greek`, `vietnamese`, `latin-ext` et `latin`.

`fonts.css` conserve les déclarations `@font-face`, les axes et les `unicode-range` de la source. Les URLs des 15
fichiers WOFF2 sont relatives à ce répertoire ; aucune requête vers Google Fonts n'est nécessaire.

Les licences SIL Open Font License 1.1 sont fournies dans :

- `OFL-Archivo.txt`, depuis <https://raw.githubusercontent.com/google/fonts/main/ofl/archivo/OFL.txt> ;
- `OFL-SourceSerif4.txt`, depuis <https://raw.githubusercontent.com/google/fonts/main/ofl/sourceserif4/OFL.txt>.

Pour une mise à jour, récupérer à nouveau la feuille source avec un user-agent de navigateur moderne, télécharger les
nouveaux WOFF2 et mettre à jour `fonts.css` en conservant les mêmes noms de fichiers lorsque les contenus sont
inchangés.

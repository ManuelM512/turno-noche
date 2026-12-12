# Temporada 3 (N3): notas de diseño

Plan: `spine.json` (35 noches, u65–u99). Se regenera con `node content-src/n3/build.mjs` a partir de `draft.mjs` (kanji), `words.mjs` (palabras con lectura de trabajo), `grammar.mjs` (títulos y patrones) y `nights-a.mjs` / `nights-b.mjs` (texto). Validación: `node content-src/n3/check-spine.mjs` (y `checkwords.mjs`, `pool.mjs` para el detalle).

## Orden de la gramática (125 puntos, 3–4 por noche)

1. **Primero lo que el turno exige** (u65–u71): pedir y explicar en el trabajo (〜てもらえませんか, わけだ, うちに, ことになっている, べき), keigo de servicio y de teléfono (させていただく, でございます, 尊敬の〜れる, とのこと, 〜次第). Mio llega sin keigo: el jugador lo enseña con ella.
2. **Después, opinar y razonar** (u69–u82): suposición y fuente (としたら, によって, とは限らない, ことはない), causa con valoración (せいで／おかげで), concesión y contraste (くせに, にしても, こそ, 一方で, というより).
3. **Matices de N3 propiamente dicho** en el tramo medio (u83–u93): grado y cambio (につれて, ほど, きる), lo casi pasado (ところだった, そうにない), registro escrito (において, をもとに, を中心に), habla íntima (もん, なんか, だって).
4. **Al final, lo que cierra arcos** (u94–u99): conectores de narración (それに／ところが／それでも), deseos y orgullo (といい, さすが), soltar (としても, てみせる, ふり, にかわって, をこめて, ことだ).
- Cada punto se presenta contra lo que ya se enseñó y se le parece (están anotados en `author_notes`: «contraste con … (uNN)»). Los pares de alto riesgo van separados por al menos tres noches: そうになる (u70) / ところだった (u89); かわりに (u88) / にかわって (u99); ばいい (u77) / ばいいのに (u86) / といい (u96).
- Las formas muy orales (もん, なんか, だって, っぽい) caen en noches de Ken, Mio o Tanaka-Mika, donde el registro casual es natural; las de cartel o noticia (につき, おそれがある, において, ご遠慮ください) caen donde hay un cartel o una tele.

## Kanji (350, diez por noche)

- Objetivo: 339 de los 340 kanji de la lista N3 de Tanos que el curso todavía no enseñaba (todos menos 幾: いくつ／いくら siguen en kana, como en N4), más 11 de uso diario en el local, los trámites y la salud: 保 健 康 介 護 証 税 診 可 結 y 無 (para 無関心 y los prefijos negativos de u91).
- Asignación por tema de la noche (los de trámites con Lucía, los de salud con Satō-san y Yuki, los de clima en el tifón y la nieve, los de crimen en la noche de la tele de Satō-san) y, dentro de eso, de más frecuente a menos. Los kanji abstractos (論 議 識 精 神) van tarde, cuando hay palabras ya conocidas para formarlos.
- Cada kanji tiene al menos una palabra en su noche; casi todos tienen dos o más. Con una sola: los que `checkwords.mjs` marca como «only1» (por ejemplo 富).

## Material N3 que quedó afuera

- **Gramática**: 〜はずだった (se infiere de はず u60 + だった), 〜ようになっている (mecanismos), 〜とともに, 〜かぎり y 〜てやる (cortados por cupo; てやる además choca con el tono del local). Lo que suele aparecer en listas N3 pero es N2 quedó fuera (ざるをえない, どころか, に限る, あげく, 末に, に基づいて, かのように). Excepción: 〜次第 (u71), porque es la frase de todos los días en el teléfono del trabajo.
- **Kanji**: 幾 (ver arriba). Se usan sin enseñar, en kana: 継 (あとつぎ), 訳 (もうしわけ), 的 (〜てき), 々 (さまざま, つぎつぎ).
- **Vocabulario**: muchas palabras N3 escritas con kanji ya se enseñaron en kana en N4 (けっか, しんぱい, ひつよう, むり, じゆう…): no se vuelven a enseñar en kanji. El plan usa compuestos nuevos que las rodean.

## Para los redactores de vocabulario

- `words` trae solo la forma escrita. La lectura de trabajo está en `words.mjs` (forma `jp|kana`): verificala, no la copies a ciegas.
- Verbos en forma de diccionario; sustantivos する escritos como sustantivo (pos `vs`); adjetivos な sin な.
- Hay homófonos de palabras ya enseñadas en kana (自信／じしん, 機会／きかい, 済む／すむ, 努める／つとめる, 速い／はやい, 石／いし…). Son intencionales: el `note` tiene que nombrar el par.
- Lecturas especiales a vigilar: 八百屋 (やおや), 白髪 (しらが), 心得 (こころえ), 得る (える), 若手, 土手, 精一杯 (せいいっぱい).
- Si cambiás una palabra, respetá: solo kanji enseñados hasta esa noche, no repetida en el curso ni en la temporada, y que el kanji de la noche siga teniendo palabra. Volvé a correr `build.mjs` y `check-spine.mjs`.
- Personajes fuera del reparto (Mika, Sōta, los Ramos, la mamá de Ken, la de Mio, el verdulero, León) no tienen líneas propias: narración o cita.

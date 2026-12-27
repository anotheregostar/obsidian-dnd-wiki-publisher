# Obelisk Companion: 100 real-player questions

These are player-facing acceptance cases using the published Waterdeep and Candlekeep wiki. They are not an invitation to guess beyond the notes. Expected facts and published source notes below were selected from the approved public snapshot, not generated from Companion answers. A correct answer may explicitly say that a requested fact is not documented.

Snapshot: vault revision `3d96d476b041f11ed98c8e29ae820fa2c79eff0b`, renderer revision `5586b507518fb24f716440445d83c95d1c0b5975`. The two campaigns are separate scopes.

- Waterdeep: 53 questions / selections.
- Candlekeep: 47 questions.
- For ambiguous questions, select a published candidate (or supply another name). The Stone follow-up verifies both number and name selection, both holders, and a subsequent pronoun reference.
- To run the exact automated checks: `COMPANION_INDEX_DIR=formatted-index node companion/tests/player-benchmark.mjs --strict`. Add `--json` for full results.
- Checks compare answer facts, source titles, response kinds and selected record counts; they also reject wrong-campaign and raw transcript metadata in visible content. These tests are pinned to this release, and do not establish correctness for unseen questions.

Results: the previous deployed version passed 82 of 100 cases; the current candidate passed all 100 in both the full browser engine and the segmented Discord Worker engine. The initial ask and multi-turn selection are treated as separate acceptance cases. No AI model calls were made.

## Waterdeep

### PCs

1. **What level is Cote?**
   - Key expected content: 5.
   - Published source: [Cote](https://anotheregostar.github.io/obelisk/n-843892b9ccdf516851621b9d.html).

2. **What's Pip's class?**
   - Key expected content: Rogue.
   - Published source: [Pip Bellycobble](https://anotheregostar.github.io/obelisk/n-99a52eb2299e340c8bc1479f.html).

3. **What race is Saman?**
   - Key expected content: Tiefling.
   - Published source: [Saman Mirza](https://anotheregostar.github.io/obelisk/n-6bc9dc3f2d16ffd6feb8195c.html).

4. **Which faction does Tinkler belong to?**
   - Key expected content: Lords of the Edge.
   - Published source: [Tinkler Rebecca Dawn](https://anotheregostar.github.io/obelisk/n-75d04831d5fcc45acd362bd8.html).

5. **Who is in our party?**
   - Key expected content: Cote; Pip; Saman; Tinkler.
   - Published source: [Cote](https://anotheregostar.github.io/obelisk/n-843892b9ccdf516851621b9d.html); [Pip Bellycobble](https://anotheregostar.github.io/obelisk/n-99a52eb2299e340c8bc1479f.html); [Saman Mirza](https://anotheregostar.github.io/obelisk/n-6bc9dc3f2d16ffd6feb8195c.html); [Tinkler Rebecca Dawn](https://anotheregostar.github.io/obelisk/n-75d04831d5fcc45acd362bd8.html).

6. **Who has the highest level in our party?**
   - Key expected content: Cote; 5.
   - Published source: [Cote](https://anotheregostar.github.io/obelisk/n-843892b9ccdf516851621b9d.html).

### NPCs

7. **Who is JB Nevercott?**
   - Key expected content: Jarlaxle; Drow.
   - Published source: [Jarlaxle](https://anotheregostar.github.io/obelisk/n-6bae8610f1ad279cdf1af7eb.html).

8. **What are Laeral's titles?**
   - Key expected content: Open Lord of Waterdeep; Lady Mage of Waterdeep.
   - Published source: [Laeral Silverhand](https://anotheregostar.github.io/obelisk/n-1136571af5134277a8df0416.html).

9. **Is Lif still alive?**
   - Key expected content: Deceased.
   - Published source: [Lif](https://anotheregostar.github.io/obelisk/n-40317f223252d5b3eb962fe6.html).

10. **Tell me about Grimble**
   - Key expected content: Tinkler's father; researcher.
   - Published source: [Grimble](https://anotheregostar.github.io/obelisk/n-0d2eac0882e886c568684169.html).

11. **Who is Hlam?**
   - Key expected content: spiritual adviser; Order of the Gauntlet.
   - Published source: [Hlam](https://anotheregostar.github.io/obelisk/n-24e6f7d8f68acc5eae30130f.html).

12. **What faction is Thorvin Twinbeard affiliated with?**
   - Key expected content: Harpers; Xanathar Guild.
   - Published source: [Thorvin Twinbeard](https://anotheregostar.github.io/obelisk/n-3df3d3a2d15c057a7066244d.html).

13. **Who is Jarlaxel?**
   - Key expected content: Jarlaxle; Drow.
   - Published source: [Jarlaxle](https://anotheregostar.github.io/obelisk/n-6bae8610f1ad279cdf1af7eb.html).

14. **Show pictures of Laeral Silverhand**
   - Key expected content: Laeral Silverhand; 2 published images.
   - Published source: [Laeral Silverhand](https://anotheregostar.github.io/obelisk/n-1136571af5134277a8df0416.html).

### Items

15. **Who has the Stone of Golorr?**
   - Key expected content: Laeral Silverhand.
   - Published source: [Stone of Golorr](https://anotheregostar.github.io/obelisk/n-24583d2b72d970f54fc6f441.html).

16. **Who currently has the Dragonstaff?**
   - Key expected content: Barok Clanghammer.
   - Published source: [Dragonstaff of Ahghairon](https://anotheregostar.github.io/obelisk/n-5288567af28322f8839afa05.html).

17. **What can the Stone of Golorr do?**
   - Key expected content: Reads the memories; Legend Lore.
   - Published source: [Stone of Golorr](https://anotheregostar.github.io/obelisk/n-24583d2b72d970f54fc6f441.html).

18. **Where did we find the Bag of Holding?**
   - Key expected content: Old Tower in the Dock Ward.
   - Published source: [Bag of Holding](https://anotheregostar.github.io/obelisk/n-e0cf1d73f9d4274053af599a.html).

19. **Where is Yalah's Necklace now?**
   - Key expected content: Tinkler Rebecca Dawn.
   - Published source: [Yalah's Necklace](https://anotheregostar.github.io/obelisk/n-1be5df9960de8e93917734e7.html).

20. **Who is carrying the Spell Arrows?**
   - Key expected content: Pip Bellycobble.
   - Published source: [Spell Arrows](https://anotheregostar.github.io/obelisk/n-3c652783af074f414dd96b6d.html).

21. **What items does Saman have?**
   - Key expected content: Bag of Holding; Saman.
   - Published source: [Bag of Holding](https://anotheregostar.github.io/obelisk/n-e0cf1d73f9d4274053af599a.html).

22. **What kind of item is the Ioun Stone of Reserve?**
   - Key expected content: Wondrous Item.
   - Published source: [Ioun Stone of Reserve](https://anotheregostar.github.io/obelisk/n-89631dbbc4e3c1582c7ff785.html).

### Quests

23. **Which quests are still active?**
   - Key expected content: Collect the Caches; Free Lif; Icewind Dale Curse; Arcane Brotherhood Expedition.
   - Published source: [Collect the Caches](https://anotheregostar.github.io/obelisk/n-9915091dd997de029325a5de.html); [Free Lif from the Trollskull Manor Disturbance](https://anotheregostar.github.io/obelisk/n-7d4dee3f6424bc50a00e607e.html); [Investigate the Icewind Dale Curse](https://anotheregostar.github.io/obelisk/n-aa83d5a31d794be43298312b.html); [Stop the Arcane Brotherhood Expedition](https://anotheregostar.github.io/obelisk/n-d3840b05697dae4a6005bb67.html).

24. **Did we complete the Dragonstaff quest?**
   - Key expected content: Completed.
   - Published source: [Find the Dragonstaff of Ahghairon](https://anotheregostar.github.io/obelisk/n-df4e21d0d48ae37856501457.html).

25. **Who gave us the Collect the Caches quest?**
   - Key expected content: Thorvin Twinbeard.
   - Published source: [Collect the Caches](https://anotheregostar.github.io/obelisk/n-9915091dd997de029325a5de.html).

26. **What do we still need to do for Investigate the Icewind Dale Curse?**
   - Key expected content: Make contact with the Harpers; Lift the curse.
   - Published source: [Investigate the Icewind Dale Curse](https://anotheregostar.github.io/obelisk/n-aa83d5a31d794be43298312b.html).

27. **What reward were we promised for Find the Dragonstaff of Ahghairon?**
   - Key expected content: 5,000 gp.
   - Published source: [Find the Dragonstaff of Ahghairon](https://anotheregostar.github.io/obelisk/n-df4e21d0d48ae37856501457.html).

28. **What is the objective of Stop the Arcane Brotherhood Expedition?**
   - Key expected content: Icewind Dale; Prisoner 237.
   - Published source: [Stop the Arcane Brotherhood Expedition](https://anotheregostar.github.io/obelisk/n-d3840b05697dae4a6005bb67.html).

29. **What are our next steps?**
   - Key expected content: Free Lif; grid.
   - Published source: [Waterdeep 2026-11-21 Session Summary](https://anotheregostar.github.io/obelisk/n-166ff5579465c5b2d70e5142.html); [Free Lif from the Trollskull Manor Disturbance](https://anotheregostar.github.io/obelisk/n-7d4dee3f6424bc50a00e607e.html).

### Locations

30. **Where is Trollskull Manor located?**
   - Key expected content: Trollskull Alley; North Ward; Waterdeep.
   - Published source: [Trollskull Manor](https://anotheregostar.github.io/obelisk/n-3688a08af599a0edae85b1ee.html); [Trollskull Alley](https://anotheregostar.github.io/obelisk/n-ca35686205b4cf09b912a850.html).

31. **Where is Neverember's Vault located?**
   - Key expected content: Calian's Converted Windmill; Dock Ward.
   - Published source: [Neverember's Vault](https://anotheregostar.github.io/obelisk/n-4999fbc837c53ce56a581025.html); [Calian's Converted Windmill](https://anotheregostar.github.io/obelisk/n-be6eb79f2bc4ecc41d0d0d93.html).

32. **Which factions are known in the Dock Ward?**
   - Key expected content: Zhentarim; Xanathar Guild; Order of the Gauntlet.
   - Published source: [Dock Ward](https://anotheregostar.github.io/obelisk/n-0c46d4014aab5dfd8ecf8731.html).

33. **What is the Scarlet Marpenoth?**
   - Key expected content: Submersible.
   - Published source: [Scarlet Marpenoth](https://anotheregostar.github.io/obelisk/n-c65b4a6944bb437fb11e2064.html).

34. **Where is Revel's End?**
   - Key expected content: Icewind Dale.
   - Published source: [Revel's End](https://anotheregostar.github.io/obelisk/n-53fa537ceaf5895ede911a1d.html).

35. **Show the physical features of Trollskull Manor**
   - Key expected content: Creaking floorboards; old pipe smoke.
   - Published source: [Trollskull Manor](https://anotheregostar.github.io/obelisk/n-3688a08af599a0edae85b1ee.html).

### Factions

36. **Who are the members of the Harpers?**
   - Key expected content: Saman Mirza; Thorvin Twinbeard.
   - Published source: [Harpers](https://anotheregostar.github.io/obelisk/n-7da74d9dc5fdae7cf313c69e.html).

37. **Who leads Bregan D'aerthe?**
   - Key expected content: Jarlaxle.
   - Published source: [Bregan D'aerthe](https://anotheregostar.github.io/obelisk/n-0a16e11e62fcb813b392157c.html).

38. **What territory does the Sea Maidens' Fair control?**
   - Key expected content: Eyecatcher; Scarlet Marpenoth.
   - Published source: [Sea Maidens' Fair](https://anotheregostar.github.io/obelisk/n-e00a53c971dda974645b47d8.html).

39. **Who are the stored rivals of City Watch?**
   - Key expected content: Zhentarim; Xanathar Guild.
   - Published source: [City Watch](https://anotheregostar.github.io/obelisk/n-d06e7b6e76069dfdc7a06890.html).

### Events

40. **What happened during Tinkler's Reunion with Grimble?**
   - Key expected content: 1,000 gold pieces; Icewind Dale.
   - Published source: [Tinkler's Reunion with Grimble](https://anotheregostar.github.io/obelisk/n-29e2437e4acadc2c325762c8.html).

41. **When did the Meeting at the Seven Masks Theatre happen?**
   - Key expected content: 2025-07-13.
   - Published source: [Meeting at the Seven Masks Theatre](https://anotheregostar.github.io/obelisk/n-aa2ab34f84feb169e1286e62.html).

42. **Who was involved in the Meeting at the Seven Masks Theatre?**
   - Key expected content: Ronquan Astaire; Saman.
   - Published source: [Meeting at the Seven Masks Theatre](https://anotheregostar.github.io/obelisk/n-aa2ab34f84feb169e1286e62.html).

### Sessions

43. **What were the key events of last Waterdeep session?**
   - Key expected content: The barrier closes around the party; The Feast of the Open Door; Tinkler reunites with his father.
   - Published source: [Waterdeep 2026-11-21 Session Summary](https://anotheregostar.github.io/obelisk/n-166ff5579465c5b2d70e5142.html).

44. **What items did we get in the last session?**
   - Key expected content: no item explicitly marked acquired/received; transfers are not acquisitions.
   - Published source: [Waterdeep 2026-11-21 Session Summary](https://anotheregostar.github.io/obelisk/n-166ff5579465c5b2d70e5142.html).

45. **What happened on October 17 2026?**
   - Key expected content: Barok Clanghammer; Golorr.
   - Published source: [Waterdeep 2026-10-17 Session Summary](https://anotheregostar.github.io/obelisk/n-a2a5c92ba3a138daa6ea2751.html).

46. **What decisions did we make last session?**
   - Key expected content: Compare clues before disturbing the upstairs grid; Search the cellar during Lif's welcome.
   - Published source: [Waterdeep 2026-11-21 Session Summary](https://anotheregostar.github.io/obelisk/n-166ff5579465c5b2d70e5142.html).

47. **When was our first session?**
   - Key expected content: 2025-04-26.
   - Published source: [Waterdeep 2025-04-26 Session Summary](https://anotheregostar.github.io/obelisk/n-998cbe0429dcbd77dd695efb.html).

### Relationships

48. **Are Jarlaxle and Laeral friends?**
   - Key expected content: Jarlaxle; Laeral Silverhand; Neutral.
   - Published source: [Waterdeep 2026-09-12 Session Summary](https://anotheregostar.github.io/obelisk/n-3d4b9f073dc5850e8801eebe.html).

49. **How does Davil Starsong feel about Pip?**
   - Key expected content: Davil Starsong; Pip Bellycobble; Friendly.
   - Published source: [Waterdeep 2026-10-17 Session Summary](https://anotheregostar.github.io/obelisk/n-a2a5c92ba3a138daa6ea2751.html).

### Profiles

50. **Show me Cote's timeline**
   - Key expected content: A quiet pin and an open delivery.
   - Published source: [Cote](https://anotheregostar.github.io/obelisk/n-843892b9ccdf516851621b9d.html).

51. **Show Pip's latest journal**
   - Key expected content: 2026-11-21; badger.
   - Published source: [Pip Summary - Waterdeep 2026-11-21](https://anotheregostar.github.io/obelisk/n-99dbef54c8033e7d4171ef74.html).

### Clarification

52. **Who has the stone?**
   - Key expected content: Stone of Golorr; Ioun Stone of Reserve; something else.
   - Published source: [Stone of Golorr](https://anotheregostar.github.io/obelisk/n-24583d2b72d970f54fc6f441.html); [Ioun Stone of Reserve](https://anotheregostar.github.io/obelisk/n-89631dbbc4e3c1582c7ff785.html).

53. **Who has the stone? [choose Ioun Stone of Reserve]**
   - Key expected content: Lords of the Edge.
   - Published source: [Ioun Stone of Reserve](https://anotheregostar.github.io/obelisk/n-89631dbbc4e3c1582c7ff785.html).


## Candlekeep

### PCs

54. **What's Carric's subclass?**
   - Key expected content: Eldritch Knight.
   - Published source: [Carric](https://anotheregostar.github.io/obelisk/n-1b1d394cfc6c08dd35f160f3.html).

55. **What class is Old Tsu?**
   - Key expected content: Monk.
   - Published source: [Old Tsu](https://anotheregostar.github.io/obelisk/n-d5e183b1557e5726e88f71fa.html).

56. **How old is Traveller?**
   - Key expected content: 40.
   - Published source: [Traveller](https://anotheregostar.github.io/obelisk/n-ac914cc1b98f6c6b9b4383cb.html).

57. **What race is Lumpy?**
   - Key expected content: Loxodon.
   - Published source: [Lumpy](https://anotheregostar.github.io/obelisk/n-2462e5e4472e69891a9182c3.html).

58. **Who are our party members?**
   - Key expected content: Carric; Lumpy; Old Tsu; Traveller.
   - Published source: [Carric](https://anotheregostar.github.io/obelisk/n-1b1d394cfc6c08dd35f160f3.html); [Lumpy](https://anotheregostar.github.io/obelisk/n-2462e5e4472e69891a9182c3.html); [Old Tsu](https://anotheregostar.github.io/obelisk/n-d5e183b1557e5726e88f71fa.html); [Traveller](https://anotheregostar.github.io/obelisk/n-ac914cc1b98f6c6b9b4383cb.html).

### NPCs

59. **Who is Alchrist?**
   - Key expected content: Dragonborn; Master Sage.
   - Published source: [Alchrist](https://anotheregostar.github.io/obelisk/n-adabf6dcb4d89dd61527229d.html).

60. **Is Salila Petzerios dead?**
   - Key expected content: Deceased.
   - Published source: [Salila Petzerios](https://anotheregostar.github.io/obelisk/n-e64e2aa59a4bcf1ebebf10bb.html).

61. **Which faction does Ratman belong to?**
   - Key expected content: Hard Shells.
   - Published source: [Ratman](https://anotheregostar.github.io/obelisk/n-c9e7f34dca3243c87171672b.html).

62. **Tell me about Astra**
   - Key expected content: Flower seller.
   - Published source: [Astra](https://anotheregostar.github.io/obelisk/n-b01e35afb468743fd32d398c.html).

63. **Who is the owner of the Bored Weasel?**
   - Key expected content: Lucas Grosner; Bored Weasel.
   - Published source: [Lucas Grosner](https://anotheregostar.github.io/obelisk/n-f19d9aee766bf891f50c146b.html).

### Items

64. **Who has the Winged Boots?**
   - Key expected content: Old Tsu.
   - Published source: [Winged Boots](https://anotheregostar.github.io/obelisk/n-29cf11c04795bb8a2f957a75.html).

65. **Where did we discover Black Moss?**
   - Key expected content: Hidden Cave in Blackgate.
   - Published source: [Black Moss](https://anotheregostar.github.io/obelisk/n-41a9d605682c13a8743479c8.html).

66. **Who owns A Deep and Creeping Darkness?**
   - Key expected content: The Line; Ratman.
   - Published source: [A Deep and Creeping Darkness](https://anotheregostar.github.io/obelisk/n-4876c49c433bfd9f8202b1c9.html).

67. **What does the Ring of Protection do?**
   - Key expected content: +1 to AC; +1 to saving throws.
   - Published source: [Ring of Protection](https://anotheregostar.github.io/obelisk/n-85dc0ae708b7a8f461e6aa77.html).

68. **Who is holding the polymorph wand?**
   - Key expected content: Traveller.
   - Published source: [Wand of Polymorph (Damaged)](https://anotheregostar.github.io/obelisk/n-ac351e9a5113a1e403fa4718.html).

69. **Who is the Ring of Protection attuned to?**
   - Key expected content: Carric.
   - Published source: [Ring of Protection](https://anotheregostar.github.io/obelisk/n-85dc0ae708b7a8f461e6aa77.html).

70. **What items does Carric carry?**
   - Key expected content: Ring of Protection; Carric's Book-Flail; Brass Dragon Scale Shield.
   - Published source: [Ring of Protection](https://anotheregostar.github.io/obelisk/n-85dc0ae708b7a8f461e6aa77.html); [Carric's Book-Flail](https://anotheregostar.github.io/obelisk/n-87229ad7c2d6d09536f9283a.html); [Brass Dragon Scale Shield](https://anotheregostar.github.io/obelisk/n-d83875179489f822b7968adf.html).

### Quests

71. **Which quests are completed?**
   - Key expected content: Investigate the Cursed Tomes.
   - Published source: [Investigate the Cursed Tomes](https://anotheregostar.github.io/obelisk/n-d7b068eab462c3ae7b04df00.html).

72. **What do we still need to do for Gather Mountain Flowers for Astra?**
   - Key expected content: mountain flowers; Astra.
   - Published source: [Gather Mountain Flowers for Astra](https://anotheregostar.github.io/obelisk/n-f1effc825772813b5bbcb8ed.html).

73. **Who gave us the Place Flowers on Lorna's Grave quest?**
   - Key expected content: Lucas Grosner.
   - Published source: [Place Flowers on Lorna's Grave](https://anotheregostar.github.io/obelisk/n-76086e819730527a9917a086.html).

74. **What is the objective of Investigate Vermillion?**
   - Key expected content: mine and its residents; Hard Shells.
   - Published source: [Investigate Vermillion](https://anotheregostar.github.io/obelisk/n-0ee265c811a4a02ffeb701d1.html).

75. **When was Protect the Caravan Routes assigned?**
   - Key expected content: 2025-07-05.
   - Published source: [Protect the Caravan Routes](https://anotheregostar.github.io/obelisk/n-e5571c313cd3d3fc9121b8c5.html).

76. **What rewards were promised for Investigate the Cursed Tomes?**
   - Key expected content: Favor from Candlekeep.
   - Published source: [Investigate the Cursed Tomes](https://anotheregostar.github.io/obelisk/n-d7b068eab462c3ae7b04df00.html).

77. **What are our next steps?**
   - Key expected content: Vermillion.
   - Published source: [Candlekeep 2026-08-07 Session Summary](https://anotheregostar.github.io/obelisk/n-82ef1618290eadc16deb384c.html); [Investigate Vermillion](https://anotheregostar.github.io/obelisk/n-0ee265c811a4a02ffeb701d1.html).

### Locations

78. **Where is the Bored Weasel?**
   - Key expected content: Mairin; Cloud Peaks.
   - Published source: [Bored Weasel](https://anotheregostar.github.io/obelisk/n-c6629220f27b6d58d2fca89c.html); [Mairin](https://anotheregostar.github.io/obelisk/n-e71906314991c9b0514b9f63.html).

79. **Where is the Aesalor Mercantile Office located?**
   - Key expected content: Blackgate District; Baldur's Gate.
   - Published source: [Aesalor Mercantile Office](https://anotheregostar.github.io/obelisk/n-f82187e44c2aa9e507ddde82.html); [Blackgate District](https://anotheregostar.github.io/obelisk/n-49060f5a454545dc2b4650e3.html).

80. **What is the climate of Cloud Peaks?**
   - Key expected content: Temperate highland.
   - Published source: [Cloud Peaks](https://anotheregostar.github.io/obelisk/n-4791b93bd9559d355c7250e2.html).

81. **What is the status of Vermillion?**
   - Key expected content: Abandoned.
   - Published source: [Vermillion](https://anotheregostar.github.io/obelisk/n-65298fc0f70e255516e60ef1.html).

### Factions

82. **Who are the known members of Amberdune Pack?**
   - Key expected content: Corvalla; Inbar; Avani; Nidala.
   - Published source: [Amberdune Pack](https://anotheregostar.github.io/obelisk/n-b00e6e3386859c77cc06cb87.html).

83. **What faction type is Flaming Fist?**
   - Key expected content: Order.
   - Published source: [Flaming Fist](https://anotheregostar.github.io/obelisk/n-509896d5ef32d1a78455f9fe.html).

84. **What territory do the Hard Shells control?**
   - Key expected content: Hidden Cave in Blackgate.
   - Published source: [Hard Shells](https://anotheregostar.github.io/obelisk/n-9f8e48fe494a20d37a85be0d.html).

85. **What are the stored rivals of the Aesalor Mercantile Consortium?**
   - Key expected content: Hard Shells.
   - Published source: [Aesalor Mercantile Consortium](https://anotheregostar.github.io/obelisk/n-6cdbeaeb9f8f6a85dbf58ed0.html).

### Events

86. **What happened during Corvalla's Confession?**
   - Key expected content: Nidala; copied books.
   - Published source: [Corvalla's Confession](https://anotheregostar.github.io/obelisk/n-2f348db392cdb54854f0f1f2.html).

87. **When did the Coast Way Ambush and Book Theft happen?**
   - Key expected content: 2026-07-10.
   - Published source: [Coast Way Ambush and Book Theft](https://anotheregostar.github.io/obelisk/n-8367d7c1dc9359cf79915a5d.html).

88. **Where was the Discovery of the Black Moss Cave?**
   - Key expected content: Canal Bridge.
   - Published source: [Discovery of the Black Moss Cave](https://anotheregostar.github.io/obelisk/n-ab5606ad4993b61446cdc185.html).

89. **Who participated in Corvalla's Confession?**
   - Key expected content: Carric; Lumpy.
   - Published source: [Corvalla's Confession](https://anotheregostar.github.io/obelisk/n-2f348db392cdb54854f0f1f2.html).

### Sessions

90. **What happened last session?**
   - Key expected content: Astra; Kerrig; Mind-Guarding Draughts.
   - Published source: [Candlekeep 2026-08-07 Session Summary](https://anotheregostar.github.io/obelisk/n-82ef1618290eadc16deb384c.html).

91. **What were the key events of last session?**
   - Key expected content: Astra recalls Vermillion; Kerrig prepares protection for sleep.
   - Published source: [Candlekeep 2026-08-07 Session Summary](https://anotheregostar.github.io/obelisk/n-82ef1618290eadc16deb384c.html).

92. **What quest updates did we have in the last session?**
   - Key expected content: Protect the Caravan Routes; Investigate Vermillion.
   - Published source: [Candlekeep 2026-08-07 Session Summary](https://anotheregostar.github.io/obelisk/n-82ef1618290eadc16deb384c.html).

93. **Recap July 25 2026**
   - Key expected content: Amberdune Pack; Alchrist; Helm of Comprehend Languages.
   - Published source: [Candlekeep 2026-07-25 Session Summary](https://anotheregostar.github.io/obelisk/n-af1bc35e8736c5e08ee4828c.html).

94. **Which items did we get on July 25 2026?**
   - Key expected content: Helm of Comprehend Languages.
   - Published source: [Candlekeep 2026-07-25 Session Summary](https://anotheregostar.github.io/obelisk/n-af1bc35e8736c5e08ee4828c.html).

### Relationships

95. **What's the relationship between Ratman and Fey Dragon Wyrmling?**
   - Key expected content: Allied; Rider.
   - Published source: [Ratman](https://anotheregostar.github.io/obelisk/n-c9e7f34dca3243c87171672b.html); [Fey Dragon Wyrmling](https://anotheregostar.github.io/obelisk/n-ee6a9eef94aae3c19bbc95a3.html).

96. **How does Të feel about Traveller?**
   - Key expected content: Allied.
   - Published source: [Candlekeep 2026-02-20 Session Summary](https://anotheregostar.github.io/obelisk/n-8a5f043ebf25ea07310ed68a.html).

### Profiles

97. **Show me Carric's timeline**
   - Key expected content: The familiars scout the approaches; Nightmare accounts fit meenlock activity.
   - Published source: [Carric](https://anotheregostar.github.io/obelisk/n-1b1d394cfc6c08dd35f160f3.html).

98. **Show Old Tsu's most recent journal**
   - Key expected content: 2026-08-07; flowers.
   - Published source: [Old Tsu Summary - Candlekeep 2026-08-07](https://anotheregostar.github.io/obelisk/n-0235b5ea4803b933c485fde8.html).

99. **Show Old Tsu's timeline for August 7 2026**
   - Key expected content: Astra recalls Vermillion; Kerrig prepares protection for sleep.
   - Published source: [Old Tsu](https://anotheregostar.github.io/obelisk/n-d5e183b1557e5726e88f71fa.html).

### Clarification

100. **Who has the wand?**
   - Key expected content: Traveller.
   - Published source: [Wand of Polymorph (Damaged)](https://anotheregostar.github.io/obelisk/n-ac351e9a5113a1e403fa4718.html).


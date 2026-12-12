// Deep Cut's answer bank. Each prompt lists correct answers in five groups,
// from the ones nearly everybody thinks of first to the ones almost nobody does.
// Within a group, "/" separates spellings of the same answer; the first is shown.

export interface Prompt {
  id: string;
  ask: string;
  tiers: [string, string, string, string, string];
}

export const PROMPTS: Prompt[] = [
  {
    id: "europe",
    ask: "Name a country in Europe",
    tiers: [
      "France|Germany|Italy|Spain|United Kingdom/uk/britain/great britain/england",
      "Portugal|Greece|Ireland|Netherlands/holland|Sweden|Norway|Poland|Switzerland|Russia|Belgium",
      "Austria|Denmark|Finland|Ukraine|Iceland|Scotland|Wales|Czechia/czech republic/czech|Hungary|Turkey|Romania",
      "Croatia|Serbia|Bulgaria|Slovakia|Slovenia|Luxembourg|Lithuania|Latvia|Estonia|Belarus|Monaco|Albania|Bosnia and Herzegovina/bosnia|Cyprus|Malta|Northern Ireland",
      "Andorra|Liechtenstein|San Marino|Vatican City/vatican/holy see|Moldova|Montenegro|North Macedonia/macedonia|Kosovo|Georgia|Armenia|Azerbaijan|Kazakhstan",
    ],
  },
  {
    id: "africa",
    ask: "Name a country in Africa",
    tiers: [
      "Egypt|South Africa|Nigeria|Kenya|Morocco",
      "Ethiopia|Ghana|Madagascar|Algeria|Tunisia|Libya|Somalia|Sudan|Congo/republic of the congo|Democratic Republic of the Congo/drc/dr congo/zaire",
      "Uganda|Tanzania|Zimbabwe|Rwanda|Senegal|Cameroon|Angola|Mali|Zambia|Namibia|Botswana|Ivory Coast/cote d'ivoire/cote divoire",
      "Mozambique|Niger|Chad|Liberia|Sierra Leone|Malawi|South Sudan|Eritrea|Mauritania|Burkina Faso|Gabon|Guinea|Benin|Togo|Gambia/the gambia|Mauritius|Lesotho|Burundi",
      "Eswatini/swaziland|Djibouti|Equatorial Guinea|Guinea-Bissau/guinea bissau|Cape Verde/cabo verde|Comoros|Seychelles|Sao Tome and Principe/sao tome|Central African Republic/car|Western Sahara",
    ],
  },
  {
    id: "states",
    ask: "Name a US state",
    tiers: [
      "California|Texas|Florida|New York|Hawaii|Alaska",
      "Washington|Ohio|Georgia|Arizona|Nevada|Illinois|Colorado|Michigan|Pennsylvania|Oregon|Virginia|Massachusetts",
      "New Jersey|Utah|Tennessee|Kentucky|Louisiana|Alabama|North Carolina|South Carolina|Wisconsin|Minnesota|Missouri|Indiana|Oklahoma|Kansas|Maryland|Montana|Maine",
      "Idaho|Iowa|Nebraska|Arkansas|Mississippi|New Mexico|Connecticut|Vermont|New Hampshire|West Virginia|Wyoming",
      "Delaware|Rhode Island|North Dakota|South Dakota",
    ],
  },
  {
    id: "elements",
    ask: "Name a chemical element",
    tiers: [
      "Oxygen|Hydrogen|Carbon|Gold|Iron|Helium",
      "Nitrogen|Silver|Copper|Sodium|Calcium|Lead|Uranium|Neon|Aluminium/aluminum|Zinc|Platinum|Chlorine|Mercury",
      "Potassium|Magnesium|Sulfur/sulphur|Lithium|Titanium|Tin|Nickel|Silicon|Plutonium|Phosphorus|Fluorine|Iodine|Argon|Radon|Cobalt|Chromium|Tungsten|Radium|Krypton|Xenon|Arsenic|Boron",
      "Beryllium|Manganese|Bromine|Cesium/caesium|Barium|Bismuth|Cadmium|Palladium|Selenium|Strontium|Vanadium|Gallium|Germanium|Antimony|Francium|Polonium|Thorium|Iridium|Osmium|Rubidium|Scandium|Zirconium|Molybdenum|Americium|Einsteinium|Neptunium|Curium|Californium|Fermium|Nobelium|Astatine",
      "Rhodium|Ruthenium|Technetium|Indium|Tellurium|Lanthanum|Cerium|Praseodymium|Neodymium|Promethium|Samarium|Europium|Gadolinium|Terbium|Dysprosium|Holmium|Erbium|Thulium|Ytterbium|Lutetium|Hafnium|Tantalum|Rhenium|Thallium|Actinium|Protactinium|Berkelium|Mendelevium|Lawrencium|Rutherfordium|Dubnium|Seaborgium|Bohrium|Hassium|Meitnerium|Darmstadtium|Roentgenium|Copernicium|Nihonium|Flerovium|Moscovium|Livermorium|Tennessine|Oganesson|Yttrium|Niobium",
    ],
  },
  {
    id: "fruit",
    ask: "Name a fruit",
    tiers: [
      "Apple|Banana|Orange|Strawberry|Grape|Watermelon",
      "Pineapple|Mango|Pear|Peach|Cherry|Blueberry|Lemon|Kiwi|Raspberry|Cantaloupe|Plum|Coconut|Lime",
      "Grapefruit|Pomegranate|Papaya|Apricot|Blackberry|Nectarine|Tangerine|Clementine|Honeydew|Avocado|Fig|Tomato|Cranberry|Melon|Passion Fruit|Date|Mandarin",
      "Dragon Fruit/pitaya|Lychee/litchi|Guava|Persimmon|Kumquat|Starfruit/carambola|Gooseberry|Elderberry|Mulberry|Boysenberry|Quince|Jackfruit|Durian|Plantain|Currant|Cherimoya|Rhubarb|Olive|Huckleberry|Tamarind|Acai",
      "Rambutan|Mangosteen|Salak/snake fruit|Longan|Loquat|Feijoa|Medlar|Soursop|Sapodilla|Ugli Fruit|Yuzu|Pawpaw|Jabuticaba|Cloudberry|Lingonberry|Ackee|Breadfruit|Kiwano/horned melon|Physalis/cape gooseberry|Bilberry|Damson|Pomelo|Miracle Fruit|Marionberry|Calamansi|Sugar Apple",
    ],
  },
  {
    id: "veg",
    ask: "Name a vegetable",
    tiers: [
      "Carrot|Broccoli|Potato|Lettuce|Corn|Pea|Spinach",
      "Tomato|Onion|Cucumber|Celery|Cabbage|Cauliflower|Green Bean|Bell Pepper/pepper|Zucchini|Mushroom|Sweet Potato",
      "Asparagus|Kale|Brussels Sprout/brussel sprout|Eggplant/aubergine|Beet/beetroot|Radish|Garlic|Squash|Pumpkin|Artichoke|Leek|Turnip|Avocado|Okra",
      "Parsnip|Bok Choy/pak choi|Fennel|Arugula/rocket|Chard/swiss chard|Collard Greens/collards|Shallot|Yam|Rutabaga/swede|Edamame|Watercress|Endive|Snow Pea|Jalapeno|Courgette",
      "Kohlrabi|Celeriac|Jicama|Salsify|Romanesco|Daikon|Taro|Cassava/yuca|Bamboo Shoot|Fiddlehead|Chayote|Sunchoke/jerusalem artichoke|Radicchio|Burdock|Lotus Root|Tomatillo|Mizuna|Samphire|Okahijiki|Water Chestnut",
    ],
  },
  {
    id: "dogs",
    ask: "Name a dog breed",
    tiers: [
      "Labrador/labrador retriever|Golden Retriever|German Shepherd|Poodle|Bulldog|Chihuahua",
      "Beagle|Pug|Husky/siberian husky|Dachshund|Rottweiler|Boxer|Corgi|Pit Bull/pitbull|Shih Tzu|Great Dane|Border Collie|Yorkshire Terrier/yorkie",
      "Dalmatian|Doberman|French Bulldog|Pomeranian|Maltese|Collie|Greyhound|Saint Bernard/st bernard|Bernese Mountain Dog|Australian Shepherd|Cocker Spaniel|Shiba Inu|Jack Russell Terrier/jack russell|Malamute/alaskan malamute|Labradoodle|Goldendoodle|Bichon Frise|Schnauzer",
      "Basset Hound|Bloodhound|Mastiff|Newfoundland|Akita|Samoyed|Chow Chow|Whippet|Weimaraner|Vizsla|Pointer|Sheltie/shetland sheepdog|Cavalier King Charles Spaniel/cavalier|Papillon|Havanese|Lhasa Apso|Bull Terrier|Boston Terrier|Shar Pei|Great Pyrenees|Afghan Hound|Irish Setter|Cane Corso|Basenji|Westie/west highland terrier",
      "Komondor|Puli|Borzoi|Saluki|Xoloitzcuintli/xolo|Leonberger|Otterhound|Bergamasco|Lagotto Romagnolo|Kooikerhondje|Azawakh|Pharaoh Hound|Tibetan Mastiff|Briard|Keeshond|Schipperke|Affenpinscher|Bedlington Terrier|Dandie Dinmont Terrier|Norwegian Lundehund|Catahoula|Rhodesian Ridgeback|Peruvian Inca Orchid|Brussels Griffon|Sloughi",
    ],
  },
  {
    id: "instruments",
    ask: "Name a musical instrument",
    tiers: [
      "Piano|Guitar|Drums/drum|Violin|Flute|Trumpet",
      "Saxophone|Cello|Clarinet|Bass/bass guitar|Harp|Trombone|Ukulele|Keyboard|Harmonica|Tuba|Xylophone",
      "Oboe|Viola|Banjo|French Horn/horn|Accordion|Bagpipes|Tambourine|Triangle|Recorder|Organ|Bassoon|Double Bass/upright bass|Mandolin|Cymbals|Synthesizer",
      "Piccolo|Harpsichord|Sitar|Didgeridoo|Bongo/bongos|Marimba|Glockenspiel|Kazoo|Lute|Steel Drum/steelpan|Timpani|Conga|Cowbell|Maracas|Castanets|Euphonium|Cornet|Bugle|Ocarina|Djembe|Tabla|Celesta|Pan Flute/panpipes",
      "Theremin|Hurdy-Gurdy/hurdy gurdy|Zither|Dulcimer|Koto|Shamisen|Erhu|Balalaika|Bouzouki|Oud|Kalimba/thumb piano|Mbira|Sackbut|Shawm|Cajon|Hang Drum/handpan|Glass Harmonica|Ondes Martenot|Bandoneon|Crumhorn|Guzheng|Sarangi|Nyckelharpa|Contrabassoon|Flugelhorn|Vibraphone",
    ],
  },
  {
    id: "olympic",
    ask: "Name an Olympic sport",
    tiers: [
      "Swimming|Gymnastics|Track and Field/athletics/running|Basketball|Soccer/football",
      "Volleyball|Tennis|Boxing|Diving|Ice Hockey/hockey|Figure Skating|Skiing|Cycling|Wrestling",
      "Fencing|Rowing|Archery|Judo|Weightlifting|Snowboarding|Table Tennis/ping pong|Golf|Bobsled/bobsleigh|Speed Skating|Surfing|Skateboarding|Taekwondo|Badminton|Sailing|Beach Volleyball|Handball|Water Polo|Equestrian",
      "Curling|Luge|Skeleton|Biathlon|Triathlon|Canoeing/kayaking|Shooting|Field Hockey|Rugby/rugby sevens|Synchronized Swimming/artistic swimming|Sport Climbing/climbing|Karate|Ski Jumping|Trampoline|Baseball|Softball|Breaking/breakdancing",
      "Modern Pentathlon|Nordic Combined|Rhythmic Gymnastics|Short Track|Freestyle Skiing|Marathon Swimming|BMX|Mountain Biking|Canoe Slalom|Lacrosse|Cricket|Polo|Tug of War|Squash|Flag Football",
    ],
  },
  {
    id: "asiacap",
    ask: "Name a capital city in Asia",
    tiers: [
      "Tokyo|Beijing|Seoul|Bangkok|New Delhi/delhi",
      "Manila|Jakarta|Singapore|Hanoi|Kuala Lumpur|Taipei|Kabul|Baghdad|Tehran",
      "Islamabad|Dhaka|Kathmandu|Riyadh|Jerusalem|Damascus|Beirut|Doha|Abu Dhabi|Pyongyang|Phnom Penh|Ulaanbaatar/ulan bator|Colombo|Ankara|Amman",
      "Vientiane|Naypyidaw/naypyitaw|Muscat|Kuwait City|Manama|Sanaa|Tashkent|Astana|Bishkek|Dushanbe|Ashgabat|Male|Thimphu|Tbilisi|Yerevan|Baku|Nicosia",
      "Dili|Bandar Seri Begawan|Sri Jayawardenepura Kotte/kotte",
    ],
  },
  {
    id: "colours",
    ask: "Name a colour",
    tiers: [
      "Red|Blue|Green|Yellow|Purple|Orange|Pink|Black|White",
      "Brown|Gray/grey|Gold|Silver|Teal|Turquoise|Navy|Violet|Indigo|Magenta|Cyan",
      "Maroon|Beige|Lavender|Crimson|Scarlet|Lime|Olive|Burgundy|Coral|Peach|Tan|Cream|Ivory|Mint|Aqua|Fuchsia|Salmon|Khaki",
      "Mauve|Lilac|Periwinkle|Chartreuse|Vermilion|Cerulean|Amber|Ochre|Taupe|Mustard|Plum|Sepia|Aquamarine|Emerald|Sapphire|Ruby|Rust|Charcoal|Sienna|Azure|Cobalt|Bronze|Copper",
      "Puce|Celadon|Gamboge|Viridian|Wenge|Fallow|Smaragdine|Glaucous|Heliotrope|Zaffre|Falu|Coquelicot|Isabelline|Eburnean|Xanadu|Wisteria|Carmine|Cinnabar|Ecru|Gunmetal|Mikado|Tyrian Purple/tyrian|Prussian Blue|Ultramarine|Celeste",
    ],
  },
  {
    id: "shakespeare",
    ask: "Name a play by Shakespeare",
    tiers: [
      "Romeo and Juliet|Hamlet|Macbeth",
      "Othello|King Lear|A Midsummer Night's Dream/midsummer night's dream|Julius Caesar|The Tempest/tempest",
      "Much Ado About Nothing|Twelfth Night|The Merchant of Venice/merchant of venice|The Taming of the Shrew/taming of the shrew|As You Like It|Richard III",
      "Antony and Cleopatra|Henry V|Richard II|Henry IV|Coriolanus|Titus Andronicus|The Winter's Tale/winter's tale|The Comedy of Errors/comedy of errors|Measure for Measure|The Merry Wives of Windsor/merry wives of windsor",
      "Cymbeline|Pericles|Timon of Athens|Troilus and Cressida|All's Well That Ends Well|Love's Labour's Lost/love's labours lost|The Two Gentlemen of Verona/two gentlemen of verona|Henry VI|Henry VIII|King John|The Two Noble Kinsmen/two noble kinsmen|Edward III",
    ],
  },
  {
    id: "bones",
    ask: "Name a bone in the human body",
    tiers: [
      "Femur|Skull|Rib|Spine",
      "Tibia|Fibula|Humerus|Pelvis|Jaw|Collarbone/clavicle|Sternum|Vertebra/vertebrae",
      "Radius|Ulna|Patella/kneecap|Scapula/shoulder blade|Mandible|Cranium|Coccyx/tailbone|Phalanges/phalanx|Hip Bone",
      "Metacarpal|Metatarsal|Tarsal|Carpal|Calcaneus/heel bone|Sacrum|Maxilla|Hyoid|Stapes/stirrup|Incus/anvil|Malleus/hammer|Talus|Ilium",
      "Ischium|Pubis|Zygomatic/cheekbone|Sphenoid|Ethmoid|Occipital|Parietal|Temporal|Frontal|Nasal|Lacrimal|Vomer|Palatine|Scaphoid|Lunate|Triquetrum|Pisiform|Trapezium|Trapezoid|Capitate|Hamate|Cuboid|Navicular|Cuneiform|Atlas|Axis|Sesamoid",
    ],
  },
  {
    id: "greek",
    ask: "Name a god or goddess from Greek myths",
    tiers: [
      "Zeus|Poseidon|Hades|Athena|Aphrodite",
      "Apollo|Ares|Hermes|Hera|Artemis|Dionysus",
      "Demeter|Hephaestus|Persephone|Eros|Nike|Kronos/cronus|Gaia|Hestia|Pan",
      "Helios|Selene|Eos|Nyx|Hecate|Nemesis|Iris|Morpheus|Hypnos|Thanatos|Uranus|Rhea|Atlas|Prometheus|Tyche|Hebe|Asclepius",
      "Eris|Hymen/hymenaios|Triton|Proteus|Nereus|Oceanus|Tethys|Themis|Mnemosyne|Hyperion|Theia|Phoebe|Coeus|Crius|Iapetus|Erebus|Chaos|Ananke|Chronos|Aether|Hemera|Tartarus|Boreas|Zephyrus|Notus|Eurus|Aeolus|Harmonia|Enyo|Deimos|Phobos|Plutus|Momus",
    ],
  },
  {
    id: "pasta",
    ask: "Name a shape of pasta",
    tiers: [
      "Spaghetti|Penne|Macaroni|Lasagna/lasagne",
      "Fettuccine|Linguine|Ravioli|Rigatoni|Fusilli|Farfalle/bow tie|Tortellini",
      "Rotini|Angel Hair/capellini|Orzo|Ziti|Gnocchi|Shells/conchiglie|Tagliatelle|Cannelloni|Manicotti|Vermicelli",
      "Pappardelle|Orecchiette|Bucatini|Ditalini|Gemelli|Cavatappi|Radiatori|Campanelle|Paccheri|Tortelloni|Agnolotti|Stelline|Rotelle/wagon wheels",
      "Trofie|Strozzapreti|Casarecce|Mafaldine|Fregola|Malloreddus|Lumache|Garganelli|Cavatelli|Anelli|Bigoli|Pici|Busiate|Fiori|Corzetti|Tripoline|Calamarata|Sagnarelli",
    ],
  },
  {
    id: "cheese",
    ask: "Name a cheese",
    tiers: [
      "Cheddar|Mozzarella|Parmesan/parmigiano|Swiss|Brie",
      "Gouda|Feta|Blue Cheese|American|Cream Cheese|Provolone|Pepper Jack|Monterey Jack|Colby",
      "Camembert|Ricotta|Gruyere|Goat Cheese/chevre|Mascarpone|Cottage Cheese|Halloumi|Edam|Stilton|Gorgonzola|Muenster|Havarti|Manchego|Roquefort|Emmental",
      "Burrata|Pecorino|Asiago|Fontina|Paneer|Queso Fresco|Raclette|Comte|Jarlsberg|Wensleydale|Red Leicester|Limburger|Taleggio|Boursin|Port Salut|Double Gloucester",
      "Epoisses|Reblochon|Munster|Vacherin|Gjetost/brunost|Casu Marzu|Stinking Bishop|Caerphilly|Lancashire|Cotija|Oaxaca|Idiazabal|Mimolette|Morbier|Tomme|Leyden|Pule|Scamorza|Stracchino|Kashkaval|Sulguni",
    ],
  },
  {
    id: "languages",
    ask: "Name a programming language",
    tiers: [
      "Python|JavaScript|Java|C++|HTML",
      "C|C#/c sharp|Ruby|PHP|Swift|SQL|TypeScript|Go/golang|Rust|Kotlin",
      "Perl|R|Scratch|Lua|Assembly|Visual Basic|MATLAB|Dart|Scala|Objective-C/objective c|BASIC|Fortran|COBOL|Pascal|Bash|Haskell",
      "Lisp|Elixir|Erlang|Clojure|F#/f sharp|Julia|Groovy|Prolog|Smalltalk|Ada|Zig|Nim|Crystal|OCaml|Scheme|Racket|Delphi|PowerShell|Solidity|Logo|Elm",
      "APL|Forth|Brainfuck|Simula|ALGOL|Eiffel|Haxe|Idris|Agda|Coq|Raku|Tcl|Awk|Chapel|Odin|Vala|Hack|Io|Pony|Mercury|Modula-2|J|Factor|Befunge|Whitespace|Malbolge|LOLCODE",
    ],
  },
  {
    id: "birds",
    ask: "Name a bird",
    tiers: [
      "Eagle|Robin|Penguin|Owl|Parrot|Pigeon|Crow|Duck",
      "Flamingo|Hawk|Blue Jay|Cardinal|Seagull/gull|Swan|Peacock|Hummingbird|Ostrich|Sparrow|Chicken|Turkey|Goose|Falcon",
      "Pelican|Woodpecker|Vulture|Toucan|Raven|Emu|Stork|Heron|Canary|Finch|Kiwi|Magpie|Dove|Puffin|Bald Eagle|Kingfisher|Albatross|Parakeet|Cockatoo|Swallow|Starling|Quail",
      "Crane|Egret|Ibis|Condor|Osprey|Kestrel|Cormorant|Wren|Nightingale|Lark|Oriole|Warbler|Macaw|Lovebird|Cassowary|Rhea|Roadrunner|Mockingbird|Pheasant|Grouse|Kookaburra|Loon|Sandpiper|Tern|Booby|Frigatebird|Bluebird|Chickadee|Nuthatch|Grackle",
      "Hoatzin|Shoebill|Kakapo|Takahe|Quetzal|Lyrebird|Bowerbird|Hornbill|Secretary Bird|Potoo|Frogmouth|Oilbird|Jacana|Avocet|Godwit|Dunnock|Chough|Bittern|Spoonbill|Hoopoe|Bee-Eater/bee eater|Roller|Motmot|Trogon|Kea|Weka|Tui|Dodo|Moa|Wryneck|Shrike|Goatsucker|Nightjar",
    ],
  },
  {
    id: "spices",
    ask: "Name a herb or spice",
    tiers: [
      "Salt|Pepper/black pepper|Basil|Cinnamon|Oregano|Garlic",
      "Paprika|Cumin|Thyme|Rosemary|Parsley|Ginger|Nutmeg|Mint|Chili Powder/chili|Cilantro/coriander|Turmeric|Dill|Sage",
      "Bay Leaf/bay|Cayenne|Cloves/clove|Curry Powder/curry|Vanilla|Allspice|Cardamom|Chives|Saffron|Tarragon|Fennel|Mustard Seed/mustard|Onion Powder|Lemongrass|Star Anise|Anise|Marjoram",
      "Sumac|Za'atar/zaatar|Fenugreek|Caraway|Celery Seed|Juniper|Mace|Garam Masala|Lavender|Chervil|Lovage|Savory|Sorrel|Five Spice|Smoked Paprika|Herbes de Provence|Sesame",
      "Asafoetida/hing|Ajwain|Nigella|Galangal|Grains of Paradise|Long Pepper|Annatto/achiote|Mahlab|Epazote|Amchur|Kaffir Lime Leaf/makrut lime|Sichuan Pepper/szechuan pepper|Pink Peppercorn|Shiso|Hyssop|Borage|Angelica|Wasabi|Tonka Bean",
    ],
  },
  {
    id: "trees",
    ask: "Name a kind of tree",
    tiers: [
      "Oak|Pine|Maple|Palm|Apple|Birch",
      "Willow|Cherry|Redwood|Christmas Tree|Spruce|Elm|Fir|Cedar|Ash|Sequoia|Banana",
      "Aspen|Poplar|Cypress|Beech|Magnolia|Dogwood|Walnut|Hickory|Sycamore|Baobab|Eucalyptus|Lemon|Orange|Olive|Coconut|Bamboo|Juniper|Holly",
      "Chestnut|Hemlock|Larch|Linden/lime tree|Mahogany|Teak|Ebony|Acacia|Hawthorn|Rowan|Yew|Alder|Hazel|Mangrove|Banyan|Joshua Tree|Cottonwood|Jacaranda|Ginkgo|Bonsai",
      "Hornbeam|Catalpa|Tamarack|Tulip Tree|Sweetgum|Black Locust/locust|Paulownia|Sassafras|Buckeye|Horse Chestnut|Monkey Puzzle|Dragon Blood Tree|Kapok|Ironwood|Balsa|Wollemi Pine|Bristlecone Pine|Ceiba|Rubber Tree|Cork Oak|Plane Tree|Sorb",
    ],
  },
  {
    id: "gems",
    ask: "Name a gemstone",
    tiers: [
      "Diamond|Ruby|Emerald|Sapphire",
      "Amethyst|Pearl|Opal|Topaz|Jade",
      "Garnet|Aquamarine|Turquoise|Onyx|Quartz|Peridot|Citrine|Amber|Jasper",
      "Moonstone|Tanzanite|Tourmaline|Lapis Lazuli/lapis|Obsidian|Agate|Malachite|Zircon|Morganite|Spinel|Bloodstone|Coral|Alexandrite|Rose Quartz|Tiger's Eye/tigers eye",
      "Labradorite|Kunzite|Iolite|Chrysoberyl|Benitoite|Painite|Taaffeite|Jadeite|Larimar|Sunstone|Carnelian|Chalcedony|Rhodochrosite|Sodalite|Fluorite|Apatite|Kyanite|Beryl|Heliodor|Andalusite|Sphene/titanite|Moissanite|Prehnite|Chrysoprase|Musgravite|Grandidierite|Serendibite",
    ],
  },
  {
    id: "dances",
    ask: "Name a style of dance",
    tiers: [
      "Ballet|Hip Hop|Tap|Salsa|Waltz",
      "Tango|Jazz|Breakdance/breaking|Swing|Ballroom|Contemporary|Line Dancing/line dance|Disco",
      "Cha Cha/cha-cha|Foxtrot|Samba|Flamenco|Irish Dance/irish dancing|Belly Dance|Square Dance|Rumba|Polka|Zumba|Twerking|Moonwalk|Macarena|Conga|Limbo",
      "Bachata|Merengue|Paso Doble|Quickstep|Charleston|Lindy Hop|Jive|Mambo|Hula|Bollywood|Krumping|Voguing/vogue|Popping|Locking|Clogging|Kathak|Bharatanatyam|Capoeira|Haka|Lambada",
      "Kizomba|Zouk|Cumbia|Forro|Bolero|Mazurka|Tarantella|Hora|Sirtaki|Fandango|Jota|Polonaise|Minuet|Gavotte|Pavane|Galliard|Hopak|Kabuki|Odissi|Kuchipudi|Lezginka|Morris Dance/morris|Reel|Jig|Hornpipe|Schuhplattler|Tinikling",
    ],
  },
  {
    id: "spoken",
    ask: "Name a language spoken today",
    tiers: [
      "English|Spanish|French|Chinese/mandarin|German",
      "Japanese|Italian|Russian|Arabic|Portuguese|Hindi|Korean",
      "Dutch|Greek|Swedish|Polish|Turkish|Hebrew|Cantonese|Vietnamese|Thai|Norwegian|Danish|Finnish|Irish/gaelic|Latin|Urdu|Bengali/bangla|Tagalog/filipino|Swahili|Sign Language/asl",
      "Persian/farsi|Punjabi|Tamil|Telugu|Marathi|Gujarati|Indonesian|Malay|Ukrainian|Czech|Hungarian|Romanian|Welsh|Icelandic|Croatian|Serbian|Bulgarian|Catalan|Basque|Afrikaans|Zulu|Yoruba|Amharic|Hawaiian|Navajo|Esperanto",
      "Quechua|Guarani|Aymara|Nahuatl|Maori|Samoan|Tongan|Fijian|Khmer|Lao|Burmese|Tibetan|Mongolian|Uzbek|Kazakh|Georgian|Armenian|Albanian|Maltese|Faroese|Sami|Breton|Cornish|Manx|Romansh|Luxembourgish|Frisian|Hausa|Igbo|Somali|Wolof|Xhosa|Malagasy|Inuktitut|Cherokee|Pashto|Kurdish|Sinhala|Nepali|Javanese|Cebuano",
    ],
  },
  {
    id: "southam",
    ask: "Name a country in South America",
    tiers: [
      "Brazil|Argentina",
      "Peru|Chile|Colombia",
      "Venezuela|Ecuador|Bolivia",
      "Uruguay|Paraguay",
      "Guyana|Suriname|French Guiana",
    ],
  },
  {
    id: "insects",
    ask: "Name an insect",
    tiers: [
      "Ant|Bee|Butterfly|Fly|Mosquito|Ladybug/ladybird",
      "Beetle|Grasshopper|Cockroach/roach|Dragonfly|Wasp|Moth|Cricket",
      "Firefly|Termite|Flea|Caterpillar|Praying Mantis/mantis|Hornet|Bumblebee|Gnat|Stick Insect/stick bug|Cicada|Louse/lice|Yellow Jacket|Horsefly",
      "Earwig|Weevil|Aphid|Locust|Katydid|Silverfish|Stink Bug|Lacewing|Bedbug/bed bug|Mayfly|Damselfly|Leafhopper|Scarab|Dung Beetle|Stag Beetle|Fruit Fly|Water Strider|Firebrat",
      "Thrips|Springtail|Mealybug|Scale Insect|Booklouse|Stonefly|Caddisfly|Snakefly|Webspinner|Scorpionfly|Antlion|Dobsonfly|Treehopper|Froghopper|Boll Weevil|Botfly|Cochineal|Walking Leaf/leaf insect|Hercules Beetle|Goliath Beetle|Tarantula Hawk",
    ],
  },
  {
    id: "flowers",
    ask: "Name a flower",
    tiers: [
      "Rose|Tulip|Sunflower|Daisy|Lily|Orchid",
      "Daffodil|Lavender|Carnation|Dandelion|Poppy|Lilac|Violet|Hibiscus|Iris|Marigold|Cherry Blossom",
      "Peony|Chrysanthemum/mum|Hydrangea|Lotus|Magnolia|Jasmine|Gardenia|Petunia|Pansy|Begonia|Azalea|Dahlia|Geranium|Zinnia|Lily of the Valley|Snapdragon|Bluebell|Morning Glory|Buttercup|Forget-Me-Not/forget me not",
      "Camellia|Gerbera|Freesia|Hyacinth|Anemone|Ranunculus|Gladiolus|Foxglove|Clematis|Wisteria|Honeysuckle|Lupine/lupin|Sweet Pea|Primrose|Crocus|Aster|Cosmos|Amaryllis|Edelweiss|Bird of Paradise|Calla Lily|Heather|Bougainvillea|Snowdrop|Protea|Plumeria/frangipani",
      "Hellebore|Delphinium|Larkspur|Columbine|Calendula|Nasturtium|Verbena|Salvia|Yarrow|Echinacea/coneflower|Allium|Scabiosa|Statice|Lisianthus|Alstroemeria|Agapanthus|Gazania|Lobelia|Cyclamen|Fuchsia|Kniphofia/red hot poker|Rafflesia|Corpse Flower|Bleeding Heart|Trillium|Hepatica|Bloodroot",
    ],
  },
  {
    id: "dinos",
    ask: "Name a dinosaur",
    tiers: [
      "Tyrannosaurus/t rex/trex|Triceratops|Velociraptor/raptor|Stegosaurus",
      "Brachiosaurus|Pterodactyl|Spinosaurus|Brontosaurus|Ankylosaurus|Diplodocus",
      "Allosaurus|Parasaurolophus|Iguanodon|Pachycephalosaurus|Dilophosaurus|Apatosaurus|Gallimimus|Compsognathus|Carnotaurus|Giganotosaurus|Mosasaurus|Plesiosaur/plesiosaurus|Archaeopteryx",
      "Utahraptor|Deinonychus|Therizinosaurus|Oviraptor|Protoceratops|Styracosaurus|Baryonyx|Argentinosaurus|Edmontosaurus|Maiasaura|Corythosaurus|Microraptor|Troodon|Ceratosaurus|Megalosaurus|Pteranodon|Quetzalcoatlus|Dimetrodon",
      "Amargasaurus|Nigersaurus|Kentrosaurus|Suchomimus|Irritator|Ouranosaurus|Psittacosaurus|Pachyrhinosaurus|Einiosaurus|Nodosaurus|Euoplocephalus|Minmi|Coelophysis|Herrerasaurus|Eoraptor|Plateosaurus|Mamenchisaurus|Dreadnoughtus|Patagotitan|Sauropelta|Yutyrannus|Dracorex|Stygimoloch|Albertosaurus|Gorgosaurus|Daspletosaurus|Tarbosaurus|Majungasaurus",
    ],
  },
  {
    id: "organs",
    ask: "Name an organ of the human body",
    tiers: [
      "Heart|Brain|Lungs/lung|Liver|Stomach|Kidney/kidneys",
      "Skin|Intestines/intestine|Small Intestine|Large Intestine/colon|Pancreas|Bladder|Appendix|Eyes/eye",
      "Gallbladder|Spleen|Esophagus/oesophagus|Thyroid|Tongue|Uterus/womb|Ovaries/ovary|Prostate|Tonsils|Ears/ear|Nose",
      "Adrenal Gland/adrenals|Pituitary Gland/pituitary|Thymus|Larynx|Trachea|Pharynx|Diaphragm|Duodenum|Rectum|Pineal Gland/pineal|Testes/testicles|Placenta",
      "Mesentery|Interstitium|Hypothalamus|Cerebellum|Ureter|Urethra|Epiglottis|Jejunum|Ileum|Cecum/caecum|Parathyroid|Lymph Nodes/lymph node|Bone Marrow|Fallopian Tube",
    ],
  },
  {
    id: "fabric",
    ask: "Name a fabric",
    tiers: [
      "Cotton|Silk|Wool|Denim|Polyester|Leather",
      "Linen|Velvet|Nylon|Satin|Spandex/lycra|Fleece|Cashmere|Lace",
      "Flannel|Rayon|Suede|Corduroy|Tweed|Chiffon|Jersey|Canvas|Felt|Acrylic|Viscose|Hemp|Tulle",
      "Chenille|Muslin|Gingham|Chambray|Twill|Taffeta|Organza|Crepe|Georgette|Poplin|Seersucker|Terry/terrycloth|Mohair|Alpaca|Angora|Merino|Gore-Tex/goretex|Microfiber|Bamboo|Burlap/hessian|Oilcloth",
      "Damask|Brocade|Chintz|Calico|Batiste|Voile|Dimity|Cheesecloth|Moleskin|Gabardine|Serge|Ottoman|Shantung|Dupioni|Charmeuse|Pongee|Toile|Madras|Sateen|Lame|Mousseline|Bouclé/boucle|Vicuna|Qiviut|Ramie|Tencel/lyocell|Ripstop|Cordura|Kevlar",
    ],
  },
  {
    id: "tools",
    ask: "Name a hand tool",
    tiers: [
      "Hammer|Screwdriver|Wrench/spanner|Saw|Pliers",
      "Drill|Tape Measure|Level|Shovel|Axe|Scissors|Knife|Rake|Chisel",
      "File|Sandpaper|Clamp|Crowbar|Mallet|Hacksaw|Utility Knife/box cutter|Allen Key/allen wrench/hex key|Socket Wrench/ratchet|Vise/vice|Trowel|Hoe|Pickaxe|Sledgehammer|Wire Cutters",
      "Awl|Plane|Square|Spokeshave|Rasp|Pry Bar|Hatchet|Bolt Cutters|Pipe Wrench|Caulking Gun|Stud Finder|Putty Knife|Tin Snips|Coping Saw|Jigsaw|Torque Wrench|Multimeter|Soldering Iron|Pruning Shears/secateurs|Machete|Scythe|Sickle",
      "Adze|Drawknife|Froe|Bradawl|Gimlet|Auger|Brace|Mattock|Billhook|Fid|Swage|Reamer|Burnisher|Marking Gauge|Bevel|Dovetail Saw|Fretsaw|Holdfast|Router Plane|Scorp|Spud|Peavey|Cant Hook|Grub Hoe|Dibber",
    ],
  },
  {
    id: "units",
    ask: "Name a unit of measurement",
    tiers: [
      "Meter/metre|Inch|Foot/feet|Mile|Pound|Kilogram/kg|Centimeter/centimetre/cm",
      "Gram|Liter/litre|Kilometer/kilometre/km|Yard|Ounce|Gallon|Second|Minute|Hour|Millimeter/millimetre/mm|Ton/tonne",
      "Celsius|Fahrenheit|Cup|Pint|Quart|Teaspoon|Tablespoon|Acre|Hectare|Volt|Watt|Calorie|Degree|Milliliter/millilitre/ml|Day|Week|Year|Kelvin",
      "Joule|Newton|Ampere/amp|Ohm|Hertz|Pascal|Light Year/light-year|Byte|Bit|Knot|Nautical Mile|Decibel|Horsepower|Stone|Fathom|Furlong|Carat|Mole|Lumen|Candela|Bar|PSI|Kilowatt Hour/kwh",
      "Parsec|Angstrom|Coulomb|Farad|Henry|Tesla|Weber|Siemens|Becquerel|Gray|Sievert|Katal|Lux|Steradian|Radian|Erg|Dyne|Barn|Smoot|Cubit|League|Rod|Chain|Hand|Gill|Dram|Grain|Slug|Torr|Atmosphere|Electronvolt|Bushel|Peck|Hogshead|Firkin|Jiffy|Shake|Fortnight",
    ],
  },
  {
    id: "ocean",
    ask: "Name an animal that lives in the sea",
    tiers: [
      "Shark|Whale|Dolphin|Octopus|Fish|Jellyfish|Turtle/sea turtle",
      "Crab|Starfish/sea star|Seal|Squid|Lobster|Shrimp|Clownfish|Stingray/ray|Seahorse|Orca/killer whale|Sea Lion|Eel",
      "Manatee|Walrus|Coral|Sea Urchin|Clam|Oyster|Mussel|Blue Whale|Narwhal|Manta Ray|Pufferfish/puffer|Swordfish|Tuna|Barracuda|Anglerfish|Otter/sea otter|Hammerhead|Great White|Beluga|Humpback|Penguin|Sea Anemone/anemone|Scallop|Plankton|Krill",
      "Cuttlefish|Nautilus|Sea Cucumber|Sea Slug/nudibranch|Moray Eel/moray|Marlin|Sailfish|Grouper|Halibut|Flounder|Cod|Sardine|Anchovy|Mackerel|Herring|Lionfish|Parrotfish|Sunfish/mola|Dugong|Sperm Whale|Whale Shark|Leopard Seal|Elephant Seal|Hermit Crab|Barnacle|Sea Sponge/sponge",
      "Blobfish|Vampire Squid|Frilled Shark|Goblin Shark|Gulper Eel|Oarfish|Viperfish|Dragonfish|Hagfish|Lamprey|Siphonophore|Comb Jelly/ctenophore|Salp|Sea Pen|Sea Butterfly|Mantis Shrimp|Horseshoe Crab|Coelacanth|Dumbo Octopus|Giant Isopod|Pistol Shrimp|Leafy Sea Dragon/sea dragon|Wobbegong|Remora|Triggerfish|Wrasse|Vaquita|Sea Snake|Box Jellyfish|Portuguese Man o' War/man o war",
    ],
  },
  {
    id: "breakfast",
    ask: "Name a breakfast food",
    tiers: [
      "Eggs/egg|Pancakes/pancake|Bacon|Cereal|Toast|Waffles/waffle",
      "Oatmeal/porridge|Sausage|French Toast|Bagel|Yogurt/yoghurt|Muffin|Hash Browns/hash brown|Croissant|Fruit|Omelette/omelet|Scrambled Eggs|Donut/doughnut",
      "Granola|Biscuits and Gravy|Breakfast Burrito|Grits|Smoothie|Crepe/crepes|Cinnamon Roll|English Muffin|Avocado Toast|Eggs Benedict|Ham|Danish|Scone|Hash|Sausage Roll",
      "Shakshuka|Huevos Rancheros|Chilaquiles|Congee|Kedgeree|Black Pudding|Baked Beans/beans on toast|Bubble and Squeak|Kippers|Quiche|Frittata|Muesli|Chia Pudding|Acai Bowl|Breakfast Sandwich|Pain au Chocolat|Dosa|Idli|Poha|Paratha",
      "Natto|Tamagoyaki|Menemen|Ful Medames/ful|Arepas/arepa|Gallo Pinto|Pastel de Nata|Medialunas|Khachapuri|Syrniki|Kaya Toast|Roti Canai|Nasi Lemak|Upma|Chakchouka|Bircher|Johnnycakes|Scrapple|Goetta|Haggis|Laverbread|Tattie Scones/potato scones|Oatcakes",
    ],
  },
  {
    id: "rivers",
    ask: "Name a river",
    tiers: [
      "Nile|Amazon|Mississippi|Thames",
      "Yangtze|Danube|Rhine|Ganges|Seine|Missouri|Colorado|Hudson|Rio Grande|Jordan",
      "Volga|Tigris|Euphrates|Mekong|Congo|Zambezi|Ohio|Columbia|St. Lawrence/saint lawrence|Tiber|Yellow River/huang he|Indus|Niger|Potomac|Delaware|Yukon",
      "Orinoco|Parana|Murray|Darling|Ob|Yenisei|Lena|Amur|Mackenzie|Elbe|Oder|Vistula|Loire|Rhone|Po|Dnieper|Don|Shannon|Severn|Tagus|Ebro|Brahmaputra|Irrawaddy|Snake|Tennessee|Arkansas|Red River|Fraser",
      "Limpopo|Orange|Okavango|Senegal|Ubangi|Kasai|Salween|Chao Phraya|Pearl River|Mur|Drava|Sava|Tisza|Dniester|Daugava|Neva|Kama|Ural|Syr Darya|Amu Darya|Helmand|Sepik|Fly|Purus|Madeira|Xingu|Tocantins|Sao Francisco|Magdalena|Uruguay|Paraguay|Whanganui|Waikato",
    ],
  },
  {
    id: "card",
    ask: "Name a card game you play with a standard deck",
    tiers: [
      "Poker|Solitaire|Go Fish|Blackjack/twenty-one/twenty one|War",
      "Rummy|Gin Rummy|Spades|Hearts|Crazy Eights|Old Maid|Bridge|Slapjack|Spit/speed",
      "Euchre|Cribbage|Texas Hold'em/texas holdem|Baccarat|President|Snap|Egyptian Ratscrew/egyptian rat screw|Spider Solitaire|FreeCell|Canasta|Pinochle|Cheat/bs/i doubt it|Kings in the Corner|Concentration/memory|Pyramid",
      "Whist|Pontoon|Cassino|Durak|Bezique|Skat|Rummy 500|Oh Hell|Golf|Nertz|Spoons|Kemps|Pig|Palace|Klondike|Scopa|Briscola|Tarot",
      "Piquet|Ecarte|Faro|Klaberjass|Belote|Jass|Sheepshead|Schafkopf|Tute|Mus|Truco|Tressette|Hanafuda|Mau Mau|Bourre|Pitch|Phase 10|Napoleon|Ninety-Nine|Cuckoo|Beggar My Neighbour|Sevens/fan tan|Calculation",
    ],
  },
  {
    id: "weather",
    ask: "Name a kind of weather",
    tiers: [
      "Rain|Snow|Sunny/sun|Cloudy/clouds|Wind/windy|Storm",
      "Thunderstorm|Hail|Fog|Tornado|Hurricane|Lightning|Thunder|Sleet|Drizzle|Blizzard",
      "Mist|Frost|Humid/humidity|Heatwave/heat wave|Monsoon|Typhoon|Cyclone|Overcast|Breeze|Freezing Rain|Gale|Drought|Rainbow|Dust Storm|Ice Storm",
      "Haze|Smog|Squall|Downpour|Flurries|Whiteout|Sandstorm|Waterspout|Hoarfrost|Dew|Graupel|Black Ice|Derecho|Microburst|Polar Vortex|Cold Snap|Indian Summer",
      "Haboob|Virga|Mammatus|Sundog/sun dog|Halo|Chinook|Foehn|Mistral|Sirocco|Bora|Pampero|Willy-Willy|Dust Devil|Petrichor|Diamond Dust|Rime|Supercell|Shelf Cloud|Haar|Ball Lightning|St. Elmo's Fire|Thundersnow|Sun Shower",
    ],
  },
  {
    id: "shapes",
    ask: "Name a geometric shape",
    tiers: [
      "Circle|Square|Triangle|Rectangle",
      "Pentagon|Hexagon|Octagon|Oval|Star|Diamond|Heart|Sphere|Cube",
      "Trapezoid/trapezium|Rhombus|Parallelogram|Cylinder|Cone|Pyramid|Ellipse|Heptagon|Decagon|Crescent|Polygon",
      "Nonagon|Dodecagon|Kite|Prism|Tetrahedron|Octahedron|Dodecahedron|Icosahedron|Torus|Semicircle|Quadrilateral|Hemisphere|Cuboid",
      "Hendecagon/undecagon|Tridecagon|Icosagon|Chiliagon|Myriagon|Deltoid|Annulus|Lune|Reuleaux Triangle|Rhombicuboctahedron|Ellipsoid|Paraboloid|Hyperboloid|Mobius Strip|Klein Bottle|Frustum|Gnomon|Trefoil|Vesica Piscis|Squircle|Astroid|Cardioid|Lemniscate|Tesseract|Hypercube",
    ],
  },
];

export const TIER_NAMES = ["Popular", "Solid", "Sharp", "Deep cut", "Rare find"];
export const TIER_POINTS = [10, 25, 50, 80, 100];
export const TIER_COLOURS = ["#8c8576", "#5f7fd6", "#2f7d4f", "#c98a12", "#d9472b"];

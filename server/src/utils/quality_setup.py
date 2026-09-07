"""
Lightweight quality-AI setup for KishanRahat.

Downloads (once) the small pretrained SqueezeNet 1.1 ONNX classifier from the
ONNX model zoo (~4.8 MB, Apache-2.0, CPU-only) plus the ImageNet class index,
and generates the deterministic non-crop reject-class table used to refuse
people / animals / vehicles / buildings / electronics / random objects.

Everything is configurable via environment variables so the model files can be
pointed at any small classification model with the same ImageNet output layout:
  QAI_MODEL_DIR        directory for model artifacts (default ./ml/models)
  QAI_CLASSIFIER_PATH  full path to the .onnx file (overrides QAI_MODEL_DIR)
  QAI_MODEL_LABELS     path to imagenet_class_index.json
  QAI_REJECT_CLASSES   output path for the generated reject table
  QAI_SETUP_SKIP_DOWNLOAD  if nonzero, never hit the network
"""
import json
import os
import re
import urllib.request

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODEL_DIR = os.environ.get("QAI_MODEL_DIR") or os.path.join(BASE_DIR, "ml", "models")
MODEL_PATH = os.environ.get("QAI_CLASSIFIER_PATH") or os.path.join(MODEL_DIR, "squeezenet1.1-7.onnx")
LABELS_PATH = os.environ.get("QAI_MODEL_LABELS") or os.path.join(MODEL_DIR, "imagenet_class_index.json")
REJECT_PATH = os.environ.get("QAI_REJECT_CLASSES") or os.path.join(MODEL_DIR, "agriculture_reject_classes.json")

MODEL_URL = "https://github.com/onnx/models/raw/main/validated/vision/classification/squeezenet/model/squeezenet1.1-7.onnx"
LABELS_URL = "https://storage.googleapis.com/download.tensorflow.org/data/imagenet_class_index.json"

USER_AGENT = {"User-Agent": "KishanRahat-QualityAI/1.0 (dev)"}


def _fetch(url, dst):
    req = urllib.request.Request(url, headers=USER_AGENT)
    with urllib.request.urlopen(req, timeout=120) as r, open(dst, "wb") as f:
        f.write(r.read())


def ensure_model_files(skip_download=False):
    os.makedirs(MODEL_DIR, exist_ok=True)
    if not os.path.exists(MODEL_PATH):
        if skip_download:
            raise RuntimeError(
                "Quality classifier model file not found and downloads are disabled "
                "(QAI_SETUP_SKIP_DOWNLOAD). Model is REQUIRED for trustworthy non-crop "
                "rejection."
            )
        print(f"Downloading lightweight quality model ({os.path.basename(MODEL_PATH)})...")
        _fetch(MODEL_URL, MODEL_PATH)
    if not os.path.exists(LABELS_PATH):
        if skip_download:
            raise RuntimeError("imagenet_class_index.json missing and downloads disabled.")
        print("Downloading ImageNet class index...")
        _fetch(LABELS_URL, LABELS_PATH)
    return MODEL_PATH, LABELS_PATH


# Labels whose appearance as the strongest predicted subject means the photo is
# NOT a crop/produce photo. Grouped by semantic family for auditability.
REJECT_PATTERNS = [
    # People and body parts
    r"\b(person|people|man|woman|boy|girl|baby|child|face|skull|family)\b",
    # Clothing / wearable textiles
    r"\b(coat|suit|jacket|shirt|tuxedo|gown|dress|kilt|apron|wrap|sarong|bolo tie|bikini|swimsuit|maillot|bathing cap|wool|mitten|glove|sock|sandal|clog|boot|sneaker|running shoe|balaclava|mask|carnival mask|gasmask|mortarboard|sombrero|cowboy hat|necklace|bracelet|ring|brooch|wallet|purse|backpack|handbag|parachute)\b",
    # Electronics and appliances
    r"\b(laptop|computer|keyboard|typewriter|monitor|screen|television|phone|cellular|remote|mouse|joystick|printer|modem|radio|cassette|cd player|ipod|vcr|dvd|projector|web site|camera|photocopier|disk drive|hard disc|floppy|tape player|microwave|dishwasher|washer|refrigerator|freezer|stove|oven|toaster|iron|vacuum|fan|switch|capacitor|transistor|grille|lamp|chandelier|sconce|flashlight|torch|spotlight)\b",
    # Vehicles and transport
    r"\b(car|sports car|race car|cab|taxi|limousine|minivan|pickup|tow truck|trailer truck|semi|ambulance|fire engine|police van|convertible|beach wagon|jeep|folding bike|mountain bike|bicycle|motor scooter|moped|motorcycle|motorbike|tractor|thresher|harvester|forklift|bulldozer|tank|armored|train|bullet train|subway|trolleybus|passenger car|freight car|flatcar|gondola|steam locomotive|airliner|airplane|warplane|bomber|fighter|wing|aircraft carrier|airship|balloon|blimp|boat|yacht|canoe|kayak|rowboat|gondola|lifeboat|schooner|trimaran|catamaran|drilling platform|submarine|hovercraft|pontoon|snowmobile|skis|snowboard)\b",
    # Buildings, structures, furniture, household items
    r"\b(fountain|church|mosque|monastery|palace|castle|temple|building|skyscraper|house|bungalow|mansion|hut|tower|shower curtain|bed|crib|cradle|chair|throne|sofa|couch|loveseat|dresser|desk|table|pool table|barber chair|rocking chair|four-poster|bookcase|china cabinet|wardrobe|cabinet|file|bath|shower|toilet|washbasin|sink|bathtub|bidet|doormat|rug|pillow|quilt|comforter|curtain|tapestry|venetian blind|clock|sundial|hourglass?|stopwatch|digital clock|wall clock|cupboard|refrigerator|certificate|scoreboard|stage|movie theater|studio|restaurant|grocery store|bookstore|cash machine|barbershop|jail|court house|library|bank|fire escape|ladder|tripod|monitor|binoculars|telescope|~oscilloscope|plate rack?)\b",
    # Kitchen / dining utensils and containers (non-produce)
    r"\b(plate|cup|goblet|mixing bowl|bowl|teapot|coffeepot|coffeemaker|percolator|pot|strainer|frying pan|wok|skillet|grill|rotisserie|cleaver|knife|spatula|ladle|spoon|fork|measuring cup|whisk|bottle|corkscrew|can opener|beer bottle|beer glass|red wine|wine bottle|wine glass|cocktail shaker|espresso|mug|pitcher|vase|bucket|barrel|carton|crate|pack|packet|water bottle|candy store|basket|shopping basket|shopping cart|handcart|wheelbarrow|tray|lotion|spray|hair spray|soap dispenser|syringe|mortar|pestle|whiskey jug)\b",
    # Tools, weapons, instruments, recreation
    r"\b(hammer|mallet|nail|screwdriver|wrench|plunger|chain saw|hook|racket|racketball|ski|snowboard|surfboard|rowboat|kite|boomerang|juggling|balance beam|parallel bars?|horizontal bar|golf ball|golfcart?|croquet ball|croquet|cliff diving?|baseball|basketball|football|soccer|rugby ball|volleyball|ping-pong ball|tennis ball|billiard|pool ball|jigsaw puzzle|accordion|banjo|bassoon|cello|clarinet|drum|flute|guitar|guitar pick|harmonica|harp|maraca|oboe|organ|piano|sax|trombone|trumpet|violin|ocarina|joystick?|plane?(no)|projector)\b",
    # Weapons / abstract / documents
    r"\b(rifle|assault rifle|revolver|muzzle|spear|sword|shield|axe|dagger|cannon|missile|torpedo|landmine|bulletproof|gas mask?|chainsaw|flamethrower|grenade|howitzer|military uniform|firearm?)\b",
    # Animals, birds, fish, insects, reptiles, amphibians (never valid produce buyers)
    r"\b(goldfish|guppy|carp|koi|axolotl|eel|sea snake|barracuda|pufferfish|ray|stingray|hammerhead|great white|tiger shark|dog|fox|wolf|dog sled|sheep|llama|bison|cow|ox|water buffalo|goat|gazelle|camel|pig|boar|lion|tiger|leopard|bear|polar bear|grizzly|panda|mongoose|hyena|wild boar|elephant|rhinoceros|hippopotamus|hippo|zebra|horse|gibbon|siamang|gorilla|chimpanzee|orangutan|slow loris|titi|squirrel monkey|spider monkey|howler monkey|lion tamarin|macaw|guinea pig|hamster|porcupine|hedgehog|rabbit|hare|kangaroo|wallaby|opossum|yak|badger|otter|skunk|raccoon|marmot|meerkat|jellyfish|anemone|brain coral|coral|flatworm|nematode|snail|slug|sea slug|chiton|nautilus|lobster|crayfish|hermit crab|isopod|pill bug|spider|scorpion|tarantula|tick|centipede|tailed frog|frog|tree frog|toad|salamander|newt|mudpuppy|triceratops|brontosaurus|stegosaurus|pteranodon|alligator|crocodile|iguana|green lizard|chameleon|frilled lizard|komodo|alligator lizard|whiptail|gecko|tusker|mammoth|sea lion|seal|walrus|dolphin|whale|killer whale|manatee|dugong|mink|ferret|weasel|marten|cat|tabby|persian cat|shorthair|cougar|lynx|leopard cat|mountain lion|cheetah|jaguar|snow leopard)\b",
    # Birds
    r"\b(rooster|hen|cock|ostrich|emu|cockatoo|lorikeet|parakeet|parrot|quail|partridge|black grouse|ptarmigan|prairie chicken|peacock|guinea fowl|junco|house finch|bulbul|robin|jay|magpie|chickadee|water ouzel|kite|bald eagle|vulture|great grey owl|frigatebird|albatross|pelican|booby|flamingo|heron|egret|bittern|southern lapwing|sandpiper|knot|dowitcher|oystercatcher|hummingbird|kingfisher|hornbill|bee eater|dragonfly|woodpecker|indigo bunting|snowbird|bunting|towhee|brambling|sparrow|lark|meadowlark|grosbeak|european gallinule|swan|red-breasted merganser|goose|duck|black swan|limpet|oyster)\b",
    # Insects, spiders, butterflies/moths (fired only when crop pixels do not match)
    r"\b(butterfly|moth|bee|hornet|wasp|ant|beetle|weevil|grasshopper|katydid|mantis|cricket|cockroach|termite|fly|dragonfly|damselfly|lacewing|aphid|leafhopper|bilberry|spider|tick)\b",
    # Natural but NOT produce (landscape, weather, geography, celestial)
    r"\b(volcano|cinder block|stone wall|mountain|hill|cliff|valley|geyser|coral|lakeside|seashore|rainstorm|sunset|sunrise|crystal|rock|stone|pebble|iceberg|glacier|sandbar|isthmus|fjord|dam|breakwater|pier|dock|jetty)",
]

# Words that signal genuine botanical / edible produce, ALWAYS exempt from the
# non-crop reject table even if they coincidentally match a reject token.
FOOD_PLANT_SAFE = [
    "corn", "ear, spike", "banana", "fig", "buckeye", "acorn", "pinecone",
    "strawberry", "pineapple", "orange", "lemon", "lime", "granny smith",
    "pomegranate", "jackfruit", "kiwi", "grape", "apple", "pear", "peach",
    "plum", "cherry", "nectarine", "apricot", "date", "mulberry", "elderberry",
    "raspberry", "blackberry", "blueberry", "cranberry", "gooseberry",
    "dragon fruit", "custard apple", "sapodilla", "guava", "avocado", "coconut",
    "papaya", "breadfruit", "mangosteen", "lychee", "rambutan", "longan",
    "tamarind", "olive", "pumpkin", "gourd", "squash", "zucchini", "melon",
    "watermelon", "honeydew", "cantaloupe", "mushroom", "fungus", "morel",
    "truffle", "gyromitra", "daisy", "leaf", "leaves", "flower", "blossom",
    "bloom", "rose", "lily", "orchid", "tulip", "daffodil", "dahlia", "peony",
    "sunflower", "marigold", "lilac", "magnolia", "hibiscus", "lotus", "iris",
    "poppy", "carnation", "gardenia", "azalea", "camellia", "cherry blossom",
    "hydrangea", "petunia", "wild flower", "bell pepper", "cucumber", "pepper",
    "beet", "carrot", "radish", "cabbage", "broccoli", "cauliflower", "lettuce",
    "spinach", "kale", "celery", "asparagus", "eggplant", "artichoke", "yam",
    "cassava", "taro", "turnip", "rutabaga", "parsnip", "horseradish", "peas",
    "beans", "soybean", "lentil", "chickpea", "gram", "peanut", "almond",
    "walnut", "pecan", "chestnut", "filbert", "hazelnut", "cashew", "pistachio",
    "macadamia", "sesame", "mustard seed", "cumin", "coriander", "fenugreek",
    "dill", "mint", "basil", "cilantro", "parsley", "thyme", "oregano", "sage",
    "rosemary", "curry", "grain", "cereal", "wheat", "barley", "rice", "paddy",
    "oats", "rye", "millet", "sorghum", "quinoa", "buckwheat", "spelt", "sawn",
    "hay", "straw", "sugarcane", "cane", "bamboo", "reed", "grass", "turmeric",
    "ginger", "garlic", "onion", "shallot", "leek", "chive", "scallion", "chilli",
    "chili", "tomato", "potato", "sweet potato", "mango", "sapota", "fennel",
    "carambola", "star fruit", "persimmon", "loquat", "jamun", "litchi",
    "chestnut", "buckeye", "horse chestnut",
]


def build_reject_table():
    with open(LABELS_PATH, encoding="utf-8") as f:
        index = json.load(f)
    compiled = [re.compile(p) for p in REJECT_PATTERNS]
    safe = set()
    for word in FOOD_PLANT_SAFE:
        safe.add(word.lower())
        safe.add(word.lower().replace(" ", "_"))
        safe.add(word.lower().replace(" ", ""))
    rejects = []
    for key, (synset, label) in index.items():
        lab = label.lower()
        if lab in safe:
            continue
        if any(re.search(p, lab) for p in compiled) or any(
            re.search(p, lab.replace("_", " ")) for p in compiled
        ):
            rejects.append(int(key))
    # Always refuse the abstract 'person' synset explicitly
    for key, (synset, label) in index.items():
        lab = label.lower()
        if lab in ("face", "person", "people", "man", "woman"):
            if int(key) not in rejects:
                rejects.append(int(key))
    rejects = sorted(set(rejects))
    with open(REJECT_PATH, "w", encoding="utf-8") as f:
        json.dump(rejects, f)
    return len(rejects)


if __name__ == "__main__":
    skip = bool(int(os.environ.get("QAI_SETUP_SKIP_DOWNLOAD", "0") or 0))
    model_path, labels_path = ensure_model_files(skip_download=skip)
    n = build_reject_table()
    print(f"model  : {model_path}")
    print(f"labels : {labels_path}")
    print(f"reject : {REJECT_PATH} ({n} non-crop classes)")
    print("quality AI setup complete.")
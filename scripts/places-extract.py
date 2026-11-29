# Step 1 of building the day-out place files: pull the candidate places out of an OpenStreetMap extract.
#   python scripts/places-extract.py netherlands-latest.osm.pbf > elements.json
# Needs pyosmium (`pip install osmium`). Writes Overpass-shaped elements ({type, id, lat, lon, tags}) so the same rules
# that read Overpass in the page (shapeAll in public/trips.js) decide what is a day out: scripts/places-build.js does that.
# The extract comes from download.geofabrik.de (free, made for this). scripts/places-world.js runs this for every
# region of the world, a few each night (.github/workflows/places.yml).
import json
import sys

import osmium

LEISURE = {'playground', 'indoor_play', 'water_park', 'ice_rink', 'bowling_alley', 'trampoline_park', 'swimming_pool', 'sports_centre'}
TOURISM = {'zoo', 'theme_park', 'museum', 'aquarium', 'attraction'}
KEEP = ('name', 'leisure', 'tourism', 'sport', 'indoor', 'covered', 'location', 'access', 'swimming_pool', 'zoo', 'min_age',
        'website', 'contact:website', 'opening_hours', 'addr:city', 'building', 'wikidata', 'boundary', 'protect_class')


def wanted(tags):
    if 'name' not in tags:
        return False
    if tags.get('tourism') == 'attraction':
        return 'wikidata' in tags  # the notable ones only; the rest is mostly statues and benches
    return (tags.get('leisure') in LEISURE or tags.get('tourism') in TOURISM or tags.get('boundary') == 'national_park'
            or ((tags.get('leisure') == 'nature_reserve' or tags.get('boundary') == 'protected_area') and tags.get('protect_class') == '2'))


def pick(tags):
    return {k: tags[k] for k in KEEP if k in tags}


class Places(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.out = []

    def node(self, n):
        if wanted(n.tags) and n.location.valid():
            self.out.append({'type': 'node', 'id': n.id, 'lat': n.location.lat, 'lon': n.location.lon, 'tags': pick(n.tags)})

    def area(self, a):
        # A closed way or a multipolygon relation: its place is the middle of its outer ring's bounding box.
        if not wanted(a.tags):
            return
        lats, lons = [], []
        for ring in a.outer_rings():
            for nr in ring:
                if nr.location.valid():
                    lats.append(nr.location.lat)
                    lons.append(nr.location.lon)
        if not lats:
            return
        kind = 'way' if a.from_way() else 'relation'
        self.out.append({'type': kind, 'id': a.orig_id(), 'center': {'lat': (min(lats) + max(lats)) / 2, 'lon': (min(lons) + max(lons)) / 2}, 'tags': pick(a.tags)})


h = Places()
h.apply_file(sys.argv[1], locations=True, idx='flex_mem')
json.dump({'elements': h.out}, sys.stdout, ensure_ascii=False)
print(f'{len(h.out)} candidate places', file=sys.stderr)

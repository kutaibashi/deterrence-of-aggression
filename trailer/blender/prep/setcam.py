"""Edit a spec camera/light quickly: python3 prep/setcam.py spec.json cam|light:<name> key=json ..."""
import json, sys
p, who = sys.argv[1], sys.argv[2]
s = json.load(open(p))
if who.startswith('light:'):
    obj = next(l for l in s['lights'] if l['name'] == who[6:])
else:
    obj = s['cameras'][who]
for kv in sys.argv[3:]:
    k, v = kv.split('=', 1)
    obj[k] = json.loads(v)
json.dump(s, open(p, 'w'), indent=2)

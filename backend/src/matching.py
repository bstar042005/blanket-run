import math
import os

import boto3

from common import clean_text, reply

dynamodb = boto3.resource("dynamodb")
bundles_table = dynamodb.Table(os.environ["BUNDLES_TABLE"])
requests_table = dynamodb.Table(os.environ["REQUESTS_TABLE"])

URGENCY_SCORE = {"high": 30, "medium": 20, "low": 10}


def haversine_km(lat1, lng1, lat2, lng2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 1)


def normalize_item(item):
    s = clean_text(item).lower().replace(" ", "")
    return s[:-1] if s.endswith("s") and len(s) > 3 else s


def handler(event, context):
    params = event.get("queryStringParameters") or {}
    city_filter = clean_text(params.get("city")).lower()
    item_filter = normalize_item(params.get("item"))
    urgency_filter = clean_text(params.get("urgency")).lower()

    bundles = bundles_table.scan().get("Items", [])
    requests = requests_table.scan().get("Items", [])

    # Compute remaining quantity per shelter request from active claimed/picked_up/delivered bundles
    fulfilled_by_req = {}
    for b in bundles:
        rid = b.get("requestId")
        if rid and b.get("status") in ("claimed", "picked_up", "delivered"):
            fulfilled_by_req[rid] = fulfilled_by_req.get(rid, 0) + int(b.get("qty", 0))

    available_bundles = [b for b in bundles if b.get("status") == "available" and int(b.get("qty", 0)) > 0]
    matches = []

    for r in requests:
        req_qty = int(r.get("qty", 0))
        remaining = max(0, req_qty - fulfilled_by_req.get(r["id"], 0))
        if remaining <= 0:
            continue

        req_item = normalize_item(r.get("item"))
        if item_filter and req_item != item_filter:
            continue

        req_urgency = clean_text(r.get("urgency") or "Medium").lower()
        if urgency_filter and req_urgency != urgency_filter:
            continue

        req_city = clean_text(r.get("city")).lower()
        if city_filter and req_city and req_city != city_filter:
            continue

        for b in available_bundles:
            if normalize_item(b.get("item")) != req_item:
                continue

            b_city = clean_text(b.get("city")).lower()
            if city_filter and b_city and b_city != city_filter:
                continue

            avail_qty = int(b.get("qty", 0))
            recommended_qty = min(avail_qty, remaining)

            dist_km = None
            try:
                if b.get("lat") and b.get("lng") and r.get("lat") and r.get("lng"):
                    dist_km = haversine_km(float(b["lat"]), float(b["lng"]), float(r["lat"]), float(r["lng"]))
            except (TypeError, ValueError):
                dist_km = None

            score = URGENCY_SCORE.get(req_urgency, 15) + min(25, recommended_qty)
            if req_city and b_city and req_city == b_city:
                score += 20
            if dist_km is not None:
                score += max(0, 20 - dist_km)

            reasons = ["Item matches shelter need"]
            if req_urgency == "high":
                reasons.append("High urgency")
            if req_city and b_city and req_city == b_city:
                reasons.append("Same city")
            if recommended_qty == remaining:
                reasons.append("Fully covers remaining need")

            matches.append({
                "bundleId": b["id"],
                "requestId": r["id"],
                "item": b.get("item"),
                "availableQty": avail_qty,
                "remainingNeed": remaining,
                "recommendedQty": recommended_qty,
                "point": b.get("point"),
                "pointAddress": b.get("address") or b.get("point"),
                "pointCity": b.get("city") or "",
                "shelter": r.get("shelter"),
                "shelterAddress": r.get("location") or r.get("shelter"),
                "shelterCity": r.get("city") or "",
                "urgency": r.get("urgency") or "Medium",
                "distanceKm": dist_km,
                "score": round(score, 1),
                "explanation": " · ".join(reasons),
            })

    matches.sort(key=lambda m: (-m["score"], m["distanceKm"] if m["distanceKm"] is not None else 9999))
    return reply(200, matches)

"""Create a small read-only data bundle from our first-party sample."""

import json
from app.main import sample, reference
from app.remote import demo_frame
from app.quality import inspect_graph, checks
from app.analysis import impact
from app.assistant import answer

p = sample()


def facts(path):
    return {
        q: answer(p, q, path, False)
        for q in (
            "Where are the cycles?",
            "Which file is most complex?",
            "Selected file",
        )
    }


print(
    json.dumps(
        dict(
            project=p,
            frames={row["sha"]: demo_frame(p, row["sha"]) for row in p["history"]},
            reference=reference(),
            quality={
                **inspect_graph(p["report"], p["sources"]),
                "checks": checks(p["report"]),
            },
            impacts={k: impact(p["report"], k) for k in p["sources"]},
            answers={k: facts(k) for k in p["sources"]},
        )
    )
)

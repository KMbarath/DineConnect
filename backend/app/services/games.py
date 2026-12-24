"""Server-authoritative game engines. Secrets (answers, target numbers, words) never leave the server."""
import random
import secrets
import uuid

from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Game, GamePlayer, GameRoom, GameScore, TableSession
from app.services import events  # noqa: F401
from app.websocket.manager import hub

GAMES = [
    ("tictactoe", "Tic-Tac-Toe", "Classic noughts and crosses for two.", 2, 2),
    ("quiz", "Quiz Challenge", "Food and general knowledge. Most points wins.", 1, 6),
    ("word_guess", "Word Guess", "Guess the dish before you run out of tries.", 1, 6),
    ("number_guess", "Number Guessing", "Find the secret number between 1 and 100.", 1, 6),
    ("trivia", "Quick Trivia", "Fast true-or-false rounds.", 1, 6),
    ("memory", "Memory Matching", "Flip cards and find all the pairs.", 1, 1),
]
QUIZ = [
    ("Which country is the origin of sushi?", ["China", "Japan", "Korea", "Thailand"], 1),
    ("Which spice gives biryani its golden colour?", ["Saffron", "Cumin", "Clove", "Mace"], 0),
    ("Which Italian city is pizza Margherita from?", ["Rome", "Milan", "Naples", "Turin"], 2),
    ("What is paneer made from?", ["Soy", "Milk", "Lentils", "Rice"], 1),
    ("Which beverage is made from fermented tea?", ["Kombucha", "Kefir", "Lassi", "Cider"], 0),
    ("Guacamole is mainly made from which fruit?", ["Mango", "Avocado", "Lime", "Papaya"], 1),
    ("A croissant is traditionally from which country?", ["Italy", "Spain", "France", "Austria"], 2),
    ("Which grain is used to make idli batter with urad dal?", ["Wheat", "Rice", "Barley", "Millet"], 1),
    ("Tiramisu means roughly...", ["Pick me up", "Sweet dream", "Little cake", "Cream cloud"], 0),
    ("Which nut is the main ingredient of marzipan?", ["Cashew", "Walnut", "Almond", "Pistachio"], 2),
]
TRIVIA = [
    ("Honey never spoils.", True), ("Tomatoes are botanically a vegetable.", False), ("Bananas grow on trees.", False),
    ("Coffee beans are actually seeds.", True), ("Peanuts are true nuts.", False), ("Chocolate comes from the cacao plant.", True),
    ("Cucumbers are mostly water.", True), ("Rice is a type of grass.", True), ("Carrots were originally purple.", True),
    ("Pineapples grow underground.", False),
]
WORDS = ["biryani", "burger", "pizza", "noodles", "samosa", "pancake", "lasagna", "falafel", "brownie", "tandoori", "espresso", "milkshake", "sandwich", "dumpling", "cheesecake"]
LINES = [(0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6)]


def ensure_games(db: Session):
    have = {g.slug for g in db.scalars(select(Game))}
    for slug, name, desc, lo, hi in GAMES:
        if slug not in have:
            db.add(Game(slug=slug, name=name, description=desc, min_players=lo, max_players=hi))
    db.flush()


def _initial_state(slug: str) -> dict:
    if slug == "tictactoe":
        return {"board": [""] * 9, "turn": 0, "winner": None, "line": None}
    if slug == "number_guess":
        return {"secret": random.SystemRandom().randint(1, 100), "low": 1, "high": 100, "guesses": [], "winner": None}
    if slug == "word_guess":
        w = secrets.choice(WORDS)
        return {"word": w, "guessed": [], "max_wrong": 6, "winner": None, "lost": False}
    if slug in ("quiz", "trivia"):
        return {"rounds": {}, "board": {}}
    return {"moves": 0, "done": False}


def _deal_questions(slug: str, existing_rounds: dict) -> list[dict]:
    source = list(QUIZ if slug == "quiz" else TRIVIA)
    count = 5 if slug == "quiz" else 8
    rng = random.SystemRandom()
    rng.shuffle(source)
    offset = len(existing_rounds)
    selected = [source[(offset + index) % len(source)] for index in range(count)]
    questions = []
    for question in selected:
        if slug == "quiz":
            prompt, options, answer = question
            order = list(range(len(options)))
            rng.shuffle(order)
            questions.append({"q": prompt, "o": [options[i] for i in order], "a": order.index(answer)})
        else:
            prompt, answer = question
            options = ["True", "False"]
            rng.shuffle(options)
            questions.append({"q": prompt, "o": options, "a": options.index("True" if answer else "False")})
    return questions


def public_state(slug: str, st: dict, status: str, guest_id=None) -> dict:
    """Strip secrets before sending to clients."""
    st = dict(st or {})
    if slug == "number_guess":
        st.pop("secret", None) if not st.get("winner") else None
    elif slug == "word_guess":
        w = st["word"]
        st["masked"] = "".join(c if c in st["guessed"] or st.get("winner") or st.get("lost") else "_" for c in w)
        st["length"] = len(w)
        st["wrong"] = [g for g in st["guessed"] if g not in w]
        if not (st.get("winner") or st.get("lost")):
            st.pop("word", None)
    elif slug in ("quiz", "trivia"):
        rounds = st.get("rounds")
        if rounds is not None:
            player_round = rounds.get(str(guest_id)) if guest_id else None
            state = {"board": st.get("board", {}), "questions_total": 5 if slug == "quiz" else 8}
            if player_round:
                state["index"] = player_round["index"]
                state["complete"] = player_round["index"] >= len(player_round["qs"])
                if not state["complete"]:
                    current = player_round["qs"][player_round["index"]]
                    state["current"] = {"q": current["q"], "o": current["o"]}
            return state
        qs = st.get("qs", [])
        st["questions_total"] = len(qs)
        if st.get("index", 0) < len(qs):
            cur = qs[st["index"]]
            st["current"] = {"q": cur["q"], "o": cur["o"]}
        st["qs"] = None
        st.pop("qs")
    return st


def room_view(db: Session, room: GameRoom, guest_id=None) -> dict:
    game = db.get(Game, room.game_id)
    players = db.scalars(select(GamePlayer).where(GamePlayer.room_id == room.id).order_by(GamePlayer.seat)).all()
    return {"id": str(room.id), "game": game.slug, "game_name": game.name, "scope": room.scope, "status": room.status, "version": room.version,
            "max_players": game.max_players, "min_players": game.min_players,
            "players": [{"guest_id": str(p.guest_id), "name": p.display_name, "seat": p.seat} for p in players],
            "state": public_state(game.slug, room.state, room.status, guest_id)}


def _push(db, room):
    hub.publish(f"game:{room.id}", "game_state_updated", {"room": {"id": str(room.id)}})


def create_room(db: Session, sess: TableSession, guest, slug: str, scope: str) -> GameRoom:
    game = db.scalar(select(Game).where(Game.slug == slug, Game.is_active.is_(True)))
    if not game:
        raise AppError(404, "game_not_found", "We don't have that game.")
    if scope == "single" and game.max_players < 1:
        raise AppError(400, "bad_scope", "Not available solo.")
    if game.min_players > 1 and scope == "single":
        raise AppError(400, "bad_scope", f"{game.name} needs at least {game.min_players} players.")
    room = GameRoom(restaurant_id=sess.restaurant_id, game_id=game.id, table_id=sess.table_id if scope in ("table", "single") else None,
                    scope=scope, status="waiting", state=_initial_state(slug), created_by_guest_id=guest.id)
    db.add(room)
    db.flush()
    _add_player(db, room, game, guest)
    db.commit()
    return room


def _add_player(db, room, game, guest):
    players = db.scalars(select(GamePlayer).where(GamePlayer.room_id == room.id)).all()
    if any(p.guest_id == guest.id for p in players):
        return
    if len(players) >= game.max_players or room.status == "finished":
        raise AppError(409, "room_full", "That room is full or already finished.")
    db.add(GamePlayer(restaurant_id=room.restaurant_id, room_id=room.id, guest_id=guest.id, display_name=guest.display_name, seat=len(players)))
    db.flush()
    if game.slug in ("quiz", "trivia"):
        state = dict(room.state or {})
        rounds = dict(state.get("rounds", {}))
        rounds[str(guest.id)] = {"qs": _deal_questions(game.slug, rounds), "index": 0}
        state["rounds"] = rounds
        state.setdefault("board", {})[guest.display_name] = 0
        room.state = state
        flag_modified(room, "state")
    if len(players) + 1 >= game.min_players and room.status == "waiting":
        room.status = "playing"
    room.version += 1


def check_access(db: Session, room: GameRoom | None, sess: TableSession) -> GameRoom:
    if not room or room.restaurant_id != sess.restaurant_id:
        raise AppError(404, "room_not_found", "Game room not found.")
    if room.scope in ("table", "single") and room.table_id != sess.table_id:
        raise AppError(403, "forbidden", "That game belongs to another table.")
    return room


def join_room(db: Session, room: GameRoom, guest):
    game = db.get(Game, room.game_id)
    if room.scope == "single" and room.created_by_guest_id != guest.id:
        raise AppError(403, "forbidden", "This is a solo game.")
    _add_player(db, room, game, guest)
    db.commit()
    hub.publish(f"game:{room.id}", "game_player_joined", {"name": guest.display_name, "guest_id": str(guest.id)})
    _push(db, room)


def _score(db, room, guest_id, name, score):
    db.add(GameScore(restaurant_id=room.restaurant_id, game_id=room.game_id, room_id=room.id, guest_id=guest_id, player_name=name, score=int(score)))


def act(db: Session, room: GameRoom, guest, action: dict) -> GameRoom:
    room = db.scalar(select(GameRoom).where(GameRoom.id == room.id).with_for_update())
    game = db.get(Game, room.game_id)
    players = db.scalars(select(GamePlayer).where(GamePlayer.room_id == room.id).order_by(GamePlayer.seat)).all()
    me = next((p for p in players if p.guest_id == guest.id), None)
    if not me:
        raise AppError(403, "not_in_room", "Join the room first.")
    if room.status != "playing":
        raise AppError(409, "not_playing", "The game hasn't started or is over." if room.status == "finished" else "Waiting for more players.")
    st, slug = dict(room.state), game.slug

    if slug == "tictactoe":
        cell = int(action.get("cell", -1))
        if st["turn"] != me.seat:
            raise AppError(409, "not_your_turn", "It's not your turn.")
        if not 0 <= cell < 9 or st["board"][cell]:
            raise AppError(400, "bad_move", "That square is taken.")
        st["board"][cell] = "X" if me.seat == 0 else "O"
        for a, b, c in LINES:
            if st["board"][a] and st["board"][a] == st["board"][b] == st["board"][c]:
                st["winner"], st["line"] = me.display_name, [a, b, c]
        if st["winner"]:
            room.status = "finished"
            _score(db, room, me.guest_id, me.display_name, 100)
        elif all(st["board"]):
            st["winner"], room.status = "draw", "finished"
        else:
            st["turn"] = 1 - st["turn"]

    elif slug == "number_guess":
        n = int(action.get("guess", 0))
        if not 1 <= n <= 100:
            raise AppError(400, "bad_guess", "Pick a number from 1 to 100.")
        if n == st["secret"]:
            hint, st["winner"], room.status = "correct", me.display_name, "finished"
            _score(db, room, me.guest_id, me.display_name, max(10, 110 - 10 * len(st["guesses"])))
        elif n < st["secret"]:
            hint, st["low"] = "higher", max(st["low"], n + 1)
        else:
            hint, st["high"] = "lower", min(st["high"], n - 1)
        st["guesses"].append({"player": me.display_name, "guess": n, "hint": hint})

    elif slug == "word_guess":
        ch = str(action.get("letter", "")).lower()[:1]
        if not ch.isalpha() or ch in st["guessed"]:
            raise AppError(400, "bad_guess", "Pick a letter you haven't tried.")
        st["guessed"].append(ch)
        wrong = [g for g in st["guessed"] if g not in st["word"]]
        if all(c in st["guessed"] for c in st["word"]):
            st["winner"], room.status = me.display_name, "finished"
            for p in players:
                _score(db, room, p.guest_id, p.display_name, 50 + 10 * (st["max_wrong"] - len(wrong)))
        elif len(wrong) >= st["max_wrong"]:
            st["lost"], room.status = True, "finished"

    elif slug in ("quiz", "trivia"):
        key = str(me.guest_id)
        player_round = st["rounds"][key]
        idx = player_round["index"]
        if idx >= len(player_round["qs"]):
            raise AppError(409, "quiz_complete", "You have already completed your questions.")
        ans = int(action.get("answer", -1))
        if ans == player_round["qs"][idx]["a"]:
            st["board"][me.display_name] = st["board"].get(me.display_name, 0) + 10
        player_round["index"] += 1
        if player_round["index"] >= len(player_round["qs"]):
            _score(db, room, me.guest_id, me.display_name, st["board"][me.display_name])
        if all(
            st["rounds"].get(str(player.guest_id), {}).get("index", 0)
            >= len(st["rounds"].get(str(player.guest_id), {}).get("qs", []))
            for player in players
        ):
            room.status = "finished"

    elif slug == "memory":
        moves, secs = int(action.get("moves", 0)), int(action.get("seconds", 0))
        if moves < 8 or secs < 5:
            raise AppError(400, "bad_result", "That result isn't possible. Play a full round.")
        score = max(0, 1000 - moves * 20 - secs * 2)
        st.update(moves=moves, done=True, score=score)
        room.status = "finished"
        _score(db, room, me.guest_id, me.display_name, score)

    room.state = st
    flag_modified(room, "state")
    room.version += 1
    db.commit()
    _push(db, room)
    return room


def leaderboard(db: Session, restaurant_id, slug: str, table_id=None, limit: int = 10):
    g = db.scalar(select(Game).where(Game.slug == slug))
    if not g:
        return []
    stmt = select(GameScore).where(GameScore.restaurant_id == restaurant_id, GameScore.game_id == g.id)
    if table_id:
        stmt = stmt.join(GameRoom, GameRoom.id == GameScore.room_id).where(GameRoom.table_id == table_id)
    rows = db.scalars(stmt.order_by(GameScore.score.desc(), GameScore.created_at).limit(limit)).all()
    return [{"name": r.player_name, "score": r.score, "at": r.created_at.isoformat()} for r in rows]

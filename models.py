"""
Data models — plain Python dataclasses.
Matches MongoDB document structure exactly.
"""
from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class Question:
    id: int
    text: str
    option_a: str
    option_b: str
    category: str

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "text": self.text,
            "option_a": self.option_a,
            "option_b": self.option_b,
            "category": self.category,
        }

    @staticmethod
    def from_dict(d: dict) -> "Question":
        return Question(
            id=int(d.get("id", 0)),
            text=d.get("text", ""),
            option_a=d.get("option_a", d.get("optionA", "")),
            option_b=d.get("option_b", d.get("optionB", "")),
            category=d.get("category", "General"),
        )


@dataclass
class Player:
    id: str
    room_id: str
    name: str
    avatar: str
    is_host: bool = False
    is_ready: bool = False
    answers: Dict[str, str] = field(default_factory=dict)
    total_score: int = 0

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "room_id": self.room_id,
            "name": self.name,
            "avatar": self.avatar,
            "is_host": self.is_host,
            "is_ready": self.is_ready,
            "answers": self.answers,
            "total_score": self.total_score,
        }

    @staticmethod
    def from_dict(d: dict) -> "Player":
        return Player(
            id=d["id"],
            room_id=d["room_id"],
            name=d["name"],
            avatar=d.get("avatar", "🦊"),
            is_host=d.get("is_host", False),
            is_ready=d.get("is_ready", False),
            answers=d.get("answers", {}),
            total_score=d.get("total_score", 0),
        )


@dataclass
class Room:
    id: str
    host_id: str
    status: str          # Lobby | Input | Finished
    game_mode: str       # Binary | Typing
    current_question_id: int = 1
    questions: List[Question] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "host_id": self.host_id,
            "status": self.status,
            "game_mode": self.game_mode,
            "current_question_id": self.current_question_id,
            "questions": [q.to_dict() for q in self.questions],
        }

    @staticmethod
    def from_dict(d: dict) -> "Room":
        return Room(
            id=d["id"],
            host_id=d["host_id"],
            status=d.get("status", "Lobby"),
            game_mode=d.get("game_mode", "Binary"),
            current_question_id=d.get("current_question_id", 1),
            questions=[Question.from_dict(q) for q in d.get("questions", [])],
        )


# ── Default question banks ────────────────────────────────────────────────────

DEFAULT_BINARY: List[Question] = [
    Question(1, "How do you view pineapple on pizza?",
             "Delicious topping!", "Absolute food crime", "Food & Drink"),
    Question(2, "Tabs or Spaces for code indentation?",
             "Tabs (Elegant & adjustable)", "Spaces (Precise & uniform)", "Tech Trivia"),
    Question(3, "What is your default sleep schedule?",
             "Early Bird (Productive mornings)", "Night Owl (Creativity after dark)", "Lifestyle"),
    Question(4, "If you could only have one pet for life:",
             "A loyal dog", "An independent cat", "Animals"),
    Question(5, "Your dream holiday destination is:",
             "Sunny beach resort", "Cozy mountain cabin", "Travel"),
]

DEFAULT_TYPING: List[Question] = [
    Question(1, "What is your worst pet peeve in remote video calls?",
             "Talking while muted", "Echo from bad audio", "Work Culture"),
    Question(2, "If gifted $1,000,000 today, what's the first thing you'd buy?",
             "A dream home in the forest", "Fly first class to Tokyo", "Life & Dreams"),
    Question(3, "What is your most controversial, non-technical opinion?",
             "Cereal goes before the milk", "Going to the cinema alone is elite", "Controversial"),
    Question(4, "Funniest Slack/Teams status message you've ever seen?",
             "Away - fixing what I broke", "AFK - negotiating with my pet", "Work Culture"),
    Question(5, "If you had to eat one food for the rest of your life?",
             "Warm pepperoni pizza", "Gourmet boba tea & cookies", "Food & Drink"),
]

AVATARS = ["🦊", "🐱", "🐨", "🐼", "🦄", "🦖", "🦁", "🦉", "👽", "👾"]

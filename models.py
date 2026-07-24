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
    Question(1, "What is your favorite food?",
             "", "", "Food & Drink"),
    Question(2, "What is your favorite place to visit (other than your country)?",
             "", "", "Travel"),
    Question(3, "What is your favorite movie (Hollywood or regional)?",
             "", "", "Entertainment"),
    Question(4, "What is your favorite book?",
             "", "", "Books & Reading"),
    Question(5, "What is your favorite subject, Math/Science?",
             "", "", "Education"),
    Question(6, "Who is your favorite Kollywood/Hollywood actor?",
             "", "", "Entertainment"),
    Question(7, "What is your favorite color?",
             "", "", "Lifestyle"),
    Question(8, "What is the best year of your life since 2010 to 2025?",
             "", "", "Life & Dreams"),
    Question(9, "What is your favorite letter?",
             "", "", "Fun"),
    Question(10, "Cars or Bikes?",
             "Cars", "Bikes", "Lifestyle"),
    Question(11, "Tea or Coffee?",
             "Tea", "Coffee", "Food & Drink"),
    Question(12, "What is your favorite language (other than mother tongue)?",
             "", "", "Culture"),
    Question(13, "What is your favorite band?",
             "", "", "Music"),
    Question(14, "What is your favorite genre in music?",
             "", "", "Music"),
    Question(15, "What is your favorite dessert?",
             "", "", "Food & Drink"),
    Question(16, "Who is your favorite Musician/Music Director?",
             "", "", "Music"),
    Question(17, "Who is your favorite Comedian?",
             "", "", "Entertainment"),
]

DEFAULT_TYPING: List[Question] = [
    Question(1, "What is your favorite food?",
             "", "", "Food & Drink"),
    Question(2, "What is your favorite place to visit (other than your country)?",
             "", "", "Travel"),
    Question(3, "What is your favorite movie (Hollywood or regional)?",
             "", "", "Entertainment"),
    Question(4, "What is your favorite book?",
             "", "", "Books & Reading"),
    Question(5, "What is your favorite subject, Math/Science?",
             "", "", "Education"),
    Question(6, "Who is your favorite Kollywood/Hollywood actor?",
             "", "", "Entertainment"),
    Question(7, "What is your favorite color?",
             "", "", "Lifestyle"),
    Question(8, "What is the best year of your life since 2010 to 2025?",
             "", "", "Life & Dreams"),
    Question(9, "What is your favorite letter?",
             "", "", "Fun"),
    Question(10, "Cars or Bikes?",
             "", "", "Lifestyle"),
    Question(11, "Tea or Coffee?",
             "", "", "Food & Drink"),
    Question(12, "What is your favorite language (other than mother tongue)?",
             "", "", "Culture"),
    Question(13, "What is your favorite band?",
             "", "", "Music"),
    Question(14, "What is your favorite genre in music?",
             "", "", "Music"),
    Question(15, "What is your favorite dessert?",
             "", "", "Food & Drink"),
    Question(16, "Who is your favorite Musician/Music Director?",
             "", "", "Music"),
    Question(17, "Who is your favorite Comedian?",
             "", "", "Entertainment"),
]

AVATARS = ["🦊", "🐱", "🐨", "🐼", "🦄", "🦖", "🦁", "🦉", "👽", "👾"]

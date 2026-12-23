import enum
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
    Enum,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from .database import Base


class Difficulty(str, enum.Enum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"
    IMPOSSIBLE = "impossible"

class RoomStatus(str, enum.Enum):
    WAITING = "waiting"
    PLAYING = "playing"
    FINISHED = "finished"


class Song(Base):
    __tablename__ = "songs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False, index=True)
    artist = Column(String, nullable=False, index=True)
    year = Column(Integer, nullable=True)
    genre = Column(String, nullable=True, index=True)
    file_path = Column(String, unique=True, nullable=False)  # e.g. "audio/xxx.mp3"
    duration_sec = Column(Float, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    start_points = relationship(
        "StartPoint", back_populates="song", cascade="all, delete-orphan"
    )


class StartPoint(Base):
    __tablename__ = "start_points"

    id = Column(Integer, primary_key=True, index=True)
    song_id = Column(
        Integer, ForeignKey("songs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    start_sec = Column(Float, nullable=False)
    difficulty = Column(Enum(Difficulty), nullable=False, default=Difficulty.MEDIUM)
    label = Column(String, nullable=True)  # e.g. "chorus", "intro", "hook"
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    song = relationship("Song", back_populates="start_points")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, nullable=False, index=True)
    email = Column(String, unique=True, nullable=True)
    password_hash = Column(String, nullable=False)
    total_score = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    room_players = relationship("RoomPlayer", back_populates="user")


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(6), unique=True, nullable=False, index=True)
    genre_filter = Column(String, nullable=True)
    status = Column(Enum(RoomStatus), nullable=False, default=RoomStatus.WAITING)
    host_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    players = relationship(
        "RoomPlayer", back_populates="room", cascade="all, delete-orphan"
    )


class RoomPlayer(Base):
    __tablename__ = "room_players"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(
        Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    score = Column(Integer, default=0, nullable=False)
    lives = Column(Integer, default=2, nullable=False)
    is_alive = Column(Boolean, default=True, nullable=False)
    joined_at = Column(DateTime, server_default=func.now())

    room = relationship("Room", back_populates="players")
    user = relationship("User", back_populates="room_players")
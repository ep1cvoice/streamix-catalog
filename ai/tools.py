import logging
import os
from typing import Any, Literal

import httpx
from langchain.tools import tool
from langchain_core.tools import ToolException

logger = logging.getLogger(__name__)
# At INFO level httpx logs full URLs, including the API key
logging.getLogger("httpx").setLevel(logging.WARNING)

BASE_URL = "https://api.themoviedb.org/3"
MAX_RESULTS = 10
# Without a vote threshold, titles rated 10.0 by three people win
MIN_VOTES = 300

MediaType = Literal["movie", "tv"]

# Same names as in src/api/tmdb.ts, so they match the genres saved in favorites
GENRES: dict[str, dict[str, int]] = {
    "movie": {
        "Action": 28,
        "Adventure": 12,
        "Animation": 16,
        "Comedy": 35,
        "Crime": 80,
        "Documentary": 99,
        "Drama": 18,
        "Family": 10751,
        "Fantasy": 14,
        "History": 36,
        "Horror": 27,
        "Music": 10402,
        "Mystery": 9648,
        "Romance": 10749,
        "Sci-Fi": 878,
        "Thriller": 53,
        "War": 10752,
        "Western": 37,
    },
    "tv": {
        "Action & Adventure": 10759,
        "Animation": 16,
        "Comedy": 35,
        "Crime": 80,
        "Documentary": 99,
        "Drama": 18,
        "Family": 10751,
        "Kids": 10762,
        "Mystery": 9648,
        "Reality": 10764,
        "Sci-Fi & Fantasy": 10765,
        "War & Politics": 10768,
        "Western": 37,
    },
}


def fetch_results(
    path: str, params: dict[str, Any] | None = None
) -> list[dict[str, Any]]:
    try:
        response = httpx.get(
            f"{BASE_URL}{path}",
            params={**(params or {}), "api_key": os.environ["TMDB_API_KEY"]},
            timeout=10,
        )
        response.raise_for_status()
        return response.json()["results"]
    except httpx.HTTPStatusError as error:
        status = error.response.status_code
        logger.error("TMDB %s failed with status %s", path, status)
        message = (
            "Title not found in TMDB." if status == 404 else "TMDB is unavailable."
        )
    except httpx.HTTPError as error:
        logger.error("TMDB %s failed: %s", path, type(error).__name__)
        message = "TMDB is unavailable."
    # Raised outside the except blocks: httpx errors carry the full URL with the API key
    raise ToolException(message)


def to_title(item: dict[str, Any], media_type: MediaType) -> dict[str, Any]:
    names = {genre_id: name for name, genre_id in GENRES[media_type].items()}
    date = item.get("release_date") or item.get("first_air_date") or ""
    return {
        "id": item["id"],
        "media_type": media_type,
        "title": item.get("title") or item.get("name"),
        "year": int(date[:4]) if date else None,
        "rating": round(item.get("vote_average", 0), 1),
        "genres": [names[i] for i in item.get("genre_ids", []) if i in names],
        "overview": item.get("overview", "")[:300],
    }


@tool
def search_titles(query: str) -> list[dict[str, Any]]:
    """Find movies and TV series by title. Searches titles only, not plots or people."""
    results = fetch_results("/search/multi", {"query": query})
    titles = [item for item in results if item["media_type"] in ("movie", "tv")]
    return [to_title(item, item["media_type"]) for item in titles[:MAX_RESULTS]]


@tool
def discover_titles(
    media_type: MediaType,
    genres: list[str] | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    max_runtime: int | None = None,
    min_rating: float | None = None,
) -> list[dict[str, Any]]:
    """Find popular movies or TV series by filters.

    Args:
        media_type: "movie" or "tv".
        genres: English genre names. A title must have all of them, so pass one or two.
        year_from: Earliest release year.
        year_to: Latest release year.
        max_runtime: Maximum length in minutes. For TV this is the episode length.
        min_rating: Minimum average rating from 0 to 10.
    """
    known = {name.lower(): genre_id for name, genre_id in GENRES[media_type].items()}
    unknown = [name for name in genres or [] if name.lower() not in known]
    if unknown:
        raise ToolException(
            f"Unknown {media_type} genres: {unknown}. Use: {', '.join(GENRES[media_type])}"
        )

    date_field = "primary_release_date" if media_type == "movie" else "first_air_date"
    filters = {
        "with_genres": ",".join(str(known[name.lower()]) for name in genres or [])
        or None,
        f"{date_field}.gte": f"{year_from}-01-01" if year_from else None,
        f"{date_field}.lte": f"{year_to}-12-31" if year_to else None,
        "with_runtime.lte": max_runtime,
        "vote_average.gte": min_rating,
        "vote_count.gte": MIN_VOTES,
        "sort_by": "popularity.desc",
    }
    params = {key: value for key, value in filters.items() if value is not None}
    results = fetch_results(f"/discover/{media_type}", params)
    return [to_title(item, media_type) for item in results[:MAX_RESULTS]]


@tool
def similar_titles(tmdb_id: int, media_type: MediaType) -> list[dict[str, Any]]:
    """Find titles similar to a given one. Take tmdb_id and media_type from another tool's result
    or from the user's favorites, never guess them."""
    # Not /similar: it matches on keywords only and returns mostly unrelated titles
    results = fetch_results(f"/{media_type}/{tmdb_id}/recommendations")
    return [to_title(item, media_type) for item in results[:MAX_RESULTS]]


@tool
def web_search(query: str) -> list[dict[str, Any]]:
    """Search the web. Use it only for what TMDB cannot answer: recent news, awards, or finding
    a title by its plot. Look up every title found here with search_titles before recommending it."""
    try:
        response = httpx.post(
            "https://api.tavily.com/search",
            headers={"Authorization": f"Bearer {os.environ['TAVILY_API_KEY']}"},
            json={"query": query, "max_results": 5},
            timeout=15,
        )
        response.raise_for_status()
        results = response.json()["results"]
    except httpx.HTTPError as error:
        logger.error("Tavily search failed: %s", error)
        raise ToolException("Web search is unavailable.") from error
    return [
        {"title": item["title"], "content": item["content"][:500]} for item in results
    ]


TOOLS = [search_titles, discover_titles, similar_titles, web_search]

# The model gets the error text and can correct itself instead of the whole chat failing
for item in TOOLS:
    item.handle_tool_error = True

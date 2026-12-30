import os
import sys

from dotenv import load_dotenv
from langchain.chat_models import init_chat_model

# utf-8-sig: PowerShell 5.1 may save .env with a BOM
load_dotenv(encoding="utf-8-sig")


def main() -> None:
    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("OPENAI_API_KEY is missing: copy .env.example to .env and fill it in")

    model = init_chat_model(os.getenv("MODEL") or "gpt-6-luna", model_provider="openai")
    response = model.invoke("Привет! Ответь одним предложением.")
    print(response.text)


if __name__ == "__main__":
    main()

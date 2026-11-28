"""`python -m smp`. Each stream registers its own typer sub-app in its package's `cli.py`."""
import importlib

import typer

app = typer.Typer(no_args_is_help=True, help="SMP robustness evaluation pipeline")

for name in ("data", "defense", "models", "attacks", "stress", "report", "manifest"):
    try:
        mod = importlib.import_module(f"smp.{name}.cli")
    except ModuleNotFoundError as exc:
        if exc.name not in (f"smp.{name}", f"smp.{name}.cli"):
            raise
        continue
    app.add_typer(mod.app, name=getattr(mod, "NAME", name))



@app.callback()
def _root() -> None:
    """SMP robustness evaluation pipeline."""


@app.command()
def version() -> None:
    """Print the contract schema version."""
    from smp.contract import SCHEMA_VERSION

    typer.echo(f"smp contract v{SCHEMA_VERSION}")


if __name__ == "__main__":
    app()

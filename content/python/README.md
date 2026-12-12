# Python track

Stepwise lessons for Python. Install Python from python.org, then import this track in Stepwise and open the first lesson.

## Install Python

Use the official download pages below. All links point at python.org.

### Windows

Download and run the installer for your system from the official Windows page: https://www.python.org/downloads/windows/

During install, keep the option that adds Python to PATH if the installer offers it.

Verify in PowerShell or Command Prompt:

```text
py --version
```

Expected output looks like `Python 3.12.3` (your version number may differ). If `py` is not found, try `python --version` from the same installer setup, or reinstall with the PATH option selected.

### Linux

Use your distribution package for Python 3, or build from the official source download: https://www.python.org/downloads/source/

The general download page is https://www.python.org/downloads/

Verify in a terminal:

```text
python3 --version
```

Expected output looks like `Python 3.12.3` (your version number may differ).

### macOS

Download the installer from the official macOS page: https://www.python.org/downloads/macos/

Verify in Terminal:

```text
python3 --version
```

Expected output looks like `Python 3.12.3` (your version number may differ).

## Running code in Stepwise

The python-run and python-test runner profiles ship in the app, so the code steps in this track run on your machine through Stepwise once Python is installed and on your PATH.

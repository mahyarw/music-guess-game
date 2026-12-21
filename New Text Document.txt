# Audio Setup

## Where to put MP3 files

Place all MP3 files in `backend/public/audio/`. The folder is `.gitignore`d, so files must be obtained separately.

## Metadata

The importer reads metadata from the MP3 ID3 tags using `mutagen`:
- `title`, `artist`, `year`, `genre`

If a field is missing in the file, the importer will warn you.

## Start Points

Each song can have multiple start points (e.g. intro, chorus, hook), each with a difficulty (`easy`, `medium`, `hard`). They are added manually via the admin panel.
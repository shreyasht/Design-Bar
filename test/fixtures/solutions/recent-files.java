import java.util.*;

class RecentFiles {
    private final LinkedHashMap<Integer, Integer> files;

    public RecentFiles(int capacity) {
        files = new LinkedHashMap<>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<Integer, Integer> eldest) {
                return size() > capacity;
            }
        };
    }

    public int open(int id) {
        Integer size = files.get(id);
        return size == null ? -1 : size;
    }

    public void save(int id, int size) {
        files.put(id, size);
    }
}

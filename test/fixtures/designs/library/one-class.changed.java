import java.util.*;

class Library {
    Map<String, String> cards = new HashMap<>();
    Map<String, Integer> owned = new HashMap<>();
    Map<String, Integer> free = new HashMap<>();
    Map<String, List<String>> queue = new HashMap<>();
    Set<String> kept = new HashSet<>();
    Map<String, Map<String, Integer>> due = new HashMap<>();

    public boolean join(String member, String card) {
        if (cards.containsKey(member)) return false;
        cards.put(member, card);
        due.put(member, new HashMap<>());
        return true;
    }

    public int add(String title, int copies) {
        owned.merge(title, copies, Integer::sum);
        for (int i = 0; i < copies; i++) next(title);
        return owned.get(title);
    }

    void next(String title) {
        List<String> waiting = queue.computeIfAbsent(title, t -> new ArrayList<>());
        if (waiting.isEmpty()) free.merge(title, 1, Integer::sum);
        else kept.add(waiting.remove(0) + "/" + title);
    }

    public String borrow(String member, String title, int day) {
        Map<String, Integer> has = due.get(member);
        if (has.containsKey(title)) return "HAS IT";
        String card = cards.get(member);
        int most = card.equals("student") ? 4 : card.equals("standard") ? 2 : 1;
        int days = card.equals("student") ? 28 : card.equals("standard") ? 14 : 7;
        if (has.size() >= most) return "LIMIT";
        if (!kept.remove(member + "/" + title)) {
            if (free.getOrDefault(title, 0) == 0) {
                if (card.equals("visitor")) return "NONE FREE";
                List<String> waiting = queue.get(title);
                if (!waiting.contains(member)) waiting.add(member);
                return "WAITING " + (waiting.indexOf(member) + 1);
            }
            free.merge(title, -1, Integer::sum);
        }
        has.put(title, day + days);
        return "DUE " + (day + days);
    }

    public int giveBack(String member, String title, int day) {
        Integer until = due.get(member).remove(title);
        if (until == null) return -1;
        next(title);
        String card = cards.get(member);
        return Math.max(0, day - until) * (card.equals("student") ? 2 : card.equals("standard") ? 5 : 10);
    }
}

import java.util.*;

class PriceHistory {
    private final Map<String, TreeMap<Integer, Integer>> prices = new HashMap<>();

    public PriceHistory() {}

    public void set(String item, int price, int day) {
        prices.computeIfAbsent(item, k -> new TreeMap<>()).put(day, price);
    }

    public int priceOn(String item, int day) {
        TreeMap<Integer, Integer> history = prices.get(item);
        Map.Entry<Integer, Integer> latest = history == null ? null : history.floorEntry(day);
        return latest == null ? -1 : latest.getValue();
    }
}

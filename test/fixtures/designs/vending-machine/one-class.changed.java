import java.util.*;

class VendingMachine {
    int[] value = {10, 5, 2, 1};
    int[] have;
    int[] in = new int[4];
    boolean card;
    Map<String, String> names = new HashMap<>();
    Map<String, Integer> prices = new HashMap<>();
    Map<String, Integer> counts = new HashMap<>();

    public VendingMachine(int ones, int twos, int fives, int tens) {
        have = new int[] {tens, fives, twos, ones};
    }

    public int stock(String slot, String product, int price, int count) {
        if (product.equals(names.get(slot))) count += counts.get(slot);
        names.put(slot, product);
        prices.put(slot, price);
        counts.put(slot, count);
        return count;
    }

    int paidIn() {
        int sum = 0;
        for (int i = 0; i < 4; i++) sum += in[i] * value[i];
        return sum;
    }

    public int insert(String money) {
        if (card) return 0;
        if (money.equals("card") && paidIn() == 0) card = true;
        for (int i = 0; i < 4; i++) if (money.equals("" + value[i])) in[i]++;
        return paidIn();
    }

    public String choose(String slot) {
        if (counts.getOrDefault(slot, 0) == 0) return "SOLD OUT";
        if (card) {
            card = false;
            counts.put(slot, counts.get(slot) - 1);
            return names.get(slot);
        }
        int back = paidIn() - prices.get(slot);
        if (back < 0) return "NOT ENOUGH";
        int[] after = new int[4];
        String text = names.get(slot);
        for (int i = 0; i < 4; i++) {
            after[i] = have[i] + in[i];
            while (back >= value[i] && after[i] > 0) {
                after[i]--;
                back -= value[i];
                text += " " + value[i];
            }
        }
        if (back > 0) return "NO CHANGE";
        have = after;
        in = new int[4];
        counts.put(slot, counts.get(slot) - 1);
        return text;
    }

    public String cancel() {
        String text = "";
        card = false;
        for (int i = 0; i < 4; i++) for (int n = 0; n < in[i]; n++) text += " " + value[i];
        in = new int[4];
        return text.trim();
    }
}
